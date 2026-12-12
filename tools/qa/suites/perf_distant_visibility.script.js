(async () => {
  const g = window.__game, q = window.__qa, view = g.renderer, vm = g.viewmodel;
  const r = view.renderer, gl = r.getContext(), sm = r.shadowMap, { scene, camera } = view;
  const hdr = view.composer.inputBuffer, rt = vm.scopeRT, battle = g.ambience.battle;
  const keys = ['smoke','tracers','flashes','fireballs','blasts'], cameras = ['world','scope'], meshes = new Map(keys.map(k => [battle[k].mesh,k]));
  const { render, renderBufferDirect: direct } = r;
  const saved = { auto: sm.autoUpdate, needs: sm.needsUpdate, target: r.getRenderTarget(), skip: window.__qaSkipRender,
    paused: g.paused, god: g.settings.godMode, now: Object.getOwnPropertyDescriptor(performance, 'now') };
  const rows = [], failures = [], restore = [], previousVisibility = {world: {}, scope: {}};
  const coverage = Object.fromEntries(cameras.map(name => [name,Object.fromEntries(keys.map(k => [k,
    { drawn:0, skipped:0, empty:0, reactivated:0, positive:0, positiveDraws:0, checks:0 }]))]));
  const check = (x,msg) => { if (!x) throw Error('distant-image: ' + msg); };
  let pass = null;
  function read(t) {
    check(r.getRenderTarget() === t, 'target changed before read');
    const w=t?.width??gl.drawingBufferWidth, h=t?.height??gl.drawingBufferHeight;
    const p=t?new Float32Array(4*w*h):new Uint8Array(4*w*h);
    gl.readPixels(0,0,w,h,gl.RGBA,t?gl.FLOAT:gl.UNSIGNED_BYTE,p);
    check(!gl.getError() && !gl.isContextLost(), 'readback error');
    return p;
  }
  function diff(a,b) {
    const x=a instanceof Float32Array?new Uint32Array(a.buffer):a;
    const y=b instanceof Float32Array?new Uint32Array(b.buffer):b;
    check(x.length && x.length===y.length,'dimensions');
    let count=0, peak=0,lo=Infinity,hi=-Infinity;
    for(let i=0;i<x.length;i+=4){
      let changed=false;
      for(let j=i;j<i+4;j++){
        if(!Number.isFinite(a[j]) || !Number.isFinite(b[j])) throw Error('non-finite color');
        if(j<i+3){lo=Math.min(lo,a[j]);hi=Math.max(hi,a[j]);}
        if(x[j]!==y[j]){changed=true;peak=Math.max(peak,Math.abs(a[j]-b[j]));}
      }
      if(changed)count++;
    }
    check(hi>lo,'blank target');
    return {pixels:a.length/4,different:count,peak};
  }
  try {
    window.__qaSkipRender=true; g.menu.close(); await g.startMatch('tdm'); g.paused=false;
    check(g.started&&g.currentWeapon?.id==='vss'&&battle.hasBlast,'no VSS or distant flipbook');
    q.god();q.releaseAll();q.place([31.5,.06,3.5],1.57,.25);q.sim(1.1);
    const stamp=performance.now();
    Object.defineProperty(performance,'now',{value:()=>stamp,configurable:true});
    check(!document.hidden&&!gl.isContextLost()&&!gl.getError(),'page state');
    check(hdr===view.composer.inputBuffer&&hdr.texture.type===1016&&!hdr.samples,'main HDR target');
    check(battle.tracers.mat.uniforms.stretch.value>0 && battle.tracers.mat.side===0,'expected stretched FrontSide sparks');
    for (const [mesh,key] of meshes) {
      check(mesh.frustumCulled&&Object.hasOwn(mesh,'intersectsFrustum'),key+' missing distant culling');
      const test=mesh.intersectsFrustum;
      restore.push(()=>{mesh.intersectsFrustum=test;});
      mesh.intersectsFrustum=function (frustum) {
        const keep=test.call(this,frustum);
        if(pass?.active){
          pass.active.tested[key]=keep;
          // Use the actual camera, geometry and renderer path in both passes.
          // The baseline overrides only this pool rejection, leaving simulation unchanged.
          if(!pass.cull)return true;
        }
        return keep;
      };
    }
    r.render=function(world,cam) {
      const t=r.getRenderTarget();
      const name=cam===vm.scopeCam&&t===rt?'scope':cam===camera&&t===hdr?'world':null;
      if(!pass||world!==scene||!name)return render.apply(this,arguments);
      check(!pass[name]&&!pass.active,'unexpected duplicate pass '+name);
      const c=pass[name]=pass.active={tested:{},drawn:{},masked:null,others:[],pose:[...cam.position.toArray(),...cam.quaternion.toArray(),...cam.projectionMatrix.elements]};
      const previous=r.renderBufferDirect;
      sm.needsUpdate=sm.autoUpdate=false;
      r.renderBufferDirect=function(cc,ss,geo,mat,obj,group) {
        if(cc!==cam||ss!==scene||r.getRenderTarget()!==t)return previous.apply(this,arguments);
        const key=meshes.get(obj);
        if(key&&key===pass.omit){c.masked=key;return;}
        const calls=r.info.render.calls, tris=r.info.render.triangles;
        const result=previous.apply(this,arguments);
        const dc=r.info.render.calls-calls, dt=r.info.render.triangles-tris;
        if(key) {
          if(!geo.instanceCount){check(dc===0&&dt===0,key+' empty submit');return result;}
          check(!c.drawn[key]&&dc===1&&dt===2*geo.instanceCount&&dt>0,key+' wrong submit');
          c.drawn[key]=geo.instanceCount;
        } else c.others.push([obj.id,geo.id,mat.id,group?.start,dc,dt]);
        return result;
      };
      try {const result=render.apply(this,arguments);c.pose.push(...cam.matrixWorldInverse.elements);c.hdr=read(t);return result;}
      finally {r.renderBufferDirect=previous;pass.active=null;}
    };
    function draw(cull,omit=null,warm=false) {
      const prev=scene._botDrawFrame, frame=g.frame,time=g.time,cell=g.pvs?.cell;
      const c={cull,omit};pass=warm?null:c;
      scene._botDrawFrame=frame;window.__qaSkipRender=false;
      try {
        vm._scopeFresh=false;
        vm._updateOptic(vm.rig,{weapon:g.currentWeapon},0);
        check(vm._scopeFresh&&rt===vm.scopeRT&&rt.width===160&&rt.height===160&&rt.texture.type===1016,'inactive scope');
        view.render(0,0,true);
        if (!warm) {
          check(c.world?.hdr&&c.scope?.hdr,'pass missing');
          c.output=read(null);
        }
        check(frame===g.frame&&time===g.time&&cell===g.pvs?.cell&&performance.now()===stamp&&r.renderBufferDirect===direct,'state leak');
        return c;
      } finally {window.__qaSkipRender=true;scene._botDrawFrame=prev;pass=null;}
    }
    function checkCorner() {
      // The card's sphere intersects, but its center along the rotated axis
      // is 0.45 * sqrt(2) beyond the corner, more than the half-width of 0.5.
      const { smoke } = battle, cam = vm.scopeCam, proj = cam.projectionMatrix.elements;
      const n = smoke.geo.instanceCount, { iPos, iMisc } = smoke.geo.attributes;
      const oldPos = cam.position.clone().fromBufferAttribute(iPos, 0), size = iMisc.getX(0), angle = iMisc.getY(0);
      check(!proj[8] && !proj[9] && smoke.mat.uniforms.aspect.value === 1 &&
        !smoke.mat.uniforms.stretch.value, 'corner projection');
      try {
        const corner = cam.position.clone().set(10 / proj[0] + .45, 10 / proj[5] + .45, -10)
          .applyMatrix4(cam.matrixWorld);
        iPos.setXYZ(0, corner.x, corner.y, corner.z);
        iMisc.setXY(0, 1, Math.PI / 4);
        smoke.geo.instanceCount = 1;
        smoke.upload(1);
        const off = draw(false).scope, on = draw(true).scope;
        check(off.drawn.smoke === 1 && on.tested.smoke === false && !on.drawn.smoke, 'missed corner rejection');
        const image = diff(off.hdr, on.hdr);
        check(image.different === 0, 'corner changed visible pixels');
        return image;
      } finally {
        iPos.setXYZ(0, oldPos.x, oldPos.y, oldPos.z);
        iMisc.setXY(0, size, angle);
        smoke.geo.instanceCount = n;
        smoke.upload(n);
      }
    }
    // Follow a bright, high puff rather than assuming fixed random column coordinates.
    function point(index) {
      const {geo}=battle.smoke, { iPos, iCol, iMisc } = geo.attributes, base=battle.columns[index].pos;
      let best=-Infinity, answer;
      for(let i=0;i<geo.instanceCount;i++) {
        const x=iPos.getX(i),y=iPos.getY(i),z=iPos.getZ(i),a=iCol.getW(i);
        if(y<48||a<.03)continue;
        const score=a*iMisc.getX(i)/(1+Math.hypot(base.x-x,base.z-z)/100);
        if(score>best){best=score;answer=[x,y,z];}
      }
      check(answer,'no smoke target');
      return answer;
    }
    const start=[31.5,.06,3.5], clear=[31.5,26,3.5];
    const poses=[
      ['opening',start,1.57,.25],
      ['ground',[3.7,.06,-8.3],2.7,-1.32],
      ['front',clear,0,0,0],
      ['horizon',[7,.08,-23.5],2.84,.02],
      ['away',[31.5,.06,3.5],-.01,1.51],
      ['event',clear,0,0],
      ['down',[-5,.08,31.5],-.22,-1.24],
      ['rear',clear,0,0,2],
      ['edge',[-27.5,.07,-4.4],-1.93,.43],
      ['return',clear,0,0,1],
    ];
    for(const [label,pos,yaw,pitch,column] of poses){
      q.place(pos,yaw,pitch);
      if(label==='opening'){
        // Match ticks 0–3 of first_use. The scope sees the previous ambience update.
        q.sim(3/15,1/15);
        q.down('Mouse2');
        const amb=g.ambience, own=Object.getOwnPropertyDescriptor(amb,'update');
        amb.update=()=>{};
        try{q.sim(1/15,1/15);}finally{if(own)Object.defineProperty(amb,'update',own);else delete amb.update;}
        check(g.currentWeapon.adsT>.16 && g.currentWeapon.adsT<.3,'first zoom step');
      }else{
        // Trigger a single standard event so the usually dormant fireball and flash pools participate.
        if(label==='event')battle.bigExplosion(battle.frontAz,255);
        q.sim(label==='event'?.1:.35,1/30);
        if(column!=null||label==='event'){
          const [x,y,z]=column!=null?point(column):[255*Math.cos(battle.frontAz),35,255*Math.sin(battle.frontAz)];
          const eye=camera.position,dx=x-eye.x,dz=z-eye.z;
          g.player.yaw=Math.atan2(-dx,-dz);
          g.player.pitch=Math.atan2(y-eye.y,Math.hypot(dx,dz));
          q.sim(.05,1/60);
        }
      }
      check(g.player.alive&&g.currentWeapon.adsT>.16&&battle.smoke.geo.instanceCount>0,'inactive '+label);
      // Populate shadows and stabilize camera-dependent material/LOD state.
      draw(true,null,true);
      const corner = label === 'return' ? checkCorner() : null;
      const firstOn=rows.length%2===0;
      const first=draw(firstOn),second=draw(!firstOn);
      const [a,b]=firstOn?[second,first]:[first,second];
      const row={label,firstOn,fov:vm.scopeCam.fov,ads:g.currentWeapon.adsT,cell:g.pvs?.cell,eye:camera.position.toArray(),output:diff(a.output,b.output),controls:{}};
      if(row.output.different)failures.push([label,'output',row.output]);
      for(const name of cameras) {
        const off=a[name],on=b[name];
        const image=diff(off.hdr,on.hdr);
        if(image.different)failures.push([label,name,image]);
        check(off.pose.every((v,i)=>v===on.pose[i])&&JSON.stringify(off.others)===JSON.stringify(on.others),'unmatched '+label+' '+name);
        for(const k of keys) {
          const count=battle[k].geo.instanceCount,m=coverage[name][k];
          check(typeof on.tested[k]==='boolean'&&on.tested[k]===off.tested[k]&&
            (off.drawn[k]??0)===count&&(on.drawn[k]??0)===(on.tested[k]?count:0),label+' '+name+' '+k+' visibility or count');
          if(!count){m.empty++;continue;}
          if(on.drawn[k]){m.drawn++;if(previousVisibility[name][k]===false)m.reactivated++;}
          else m.skipped++;
          previousVisibility[name][k]=!!on.drawn[k];
        }
        row[name]={...image,drawn:on.drawn,all:off.drawn};
      }
      // A separate positive control must change actual pixels, not merely issue a draw call.
      if(column!=null)for(const k of ['smoke']) {
        const canTry=cameras.some(n=>b[n].drawn[k]&&!coverage[n][k].positiveDraws&&coverage[n][k].checks<4);
        if(!canTry && !corner)continue;
        const p=draw(true,k);
        row.controls[k]={};
        for(const n of cameras) {
          const changed=diff(b[n].hdr,p[n].hdr).different;
          row.controls[k][n]=changed;
          const m=coverage[n][k];
          if(b[n].drawn[k]){
            check(p[n].masked===k&&p[n].tested[k]&&!p[n].drawn[k],label+' failed suppression '+n+' '+k);
            m.checks++;m.positive+=changed;
            if(changed)m.positiveDraws++;
          }
          else if(changed)failures.push([label,n,k,'unstable control',changed]);
        }
      }
      if (corner) {
        check(b.scope.drawn.smoke === battle.smoke.geo.instanceCount && row.controls.smoke.scope > 0,
          'restored smoke did not change scope pixels');
        row.corner = corner;
      }
      rows.push(row);
      if(label==='opening')g.ambience.update(1/15);
    }
    for(const name of cameras)for(const [k,v] of Object.entries(coverage[name])) {
      if(k==='smoke'&&(v.drawn<2||v.skipped<1||!v.reactivated||!v.positiveDraws))failures.push([name,k,'coverage',v]);
    }
    for(const k of keys)if(!rows.some(row=>row.scope.all[k]))failures.push([k,'pool never active']);
    const pixels=Object.fromEntries([...cameras,'output'].map(n=>[n,rows.reduce((s,row)=>s+row[n].pixels,0)]));
    return {checked:!failures.length,failures,coverage,pixels,rows,
      legend:'drawn = nonempty production submissions, positiveDraws = real HDR differences after omitting that pool, positive = total changed pixels from these checks'};
  } finally {
    for(const undo of restore)undo();
    r.render=render;r.renderBufferDirect=direct;
    sm.autoUpdate=saved.auto;sm.needsUpdate=saved.needs;r.setRenderTarget(saved.target);
    if(saved.now)Object.defineProperty(performance,'now',saved.now);else delete performance.now;
    q.releaseAll();g.paused=saved.paused;g.settings.godMode=saved.god;
    vm._scopeFresh=false;vm.scopeLensMat.uniforms.fade.value=0;
    window.__qaSkipRender=saved.skip;
  }
})()
