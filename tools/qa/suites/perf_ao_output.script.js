// Compare final canvas pixels at two internal sizes. Synchronous readbacks invalidate frame timings.
(async () => {
  const g=window.__game, q=window.__qa, R=g.renderer, r=R.renderer, ao=R.aoPass, gl=r.getContext();
  const saved=[window.__qaSkipRender,g.settings.godMode,g.paused], rows=[], undo=[];
  function check(ok,label){if(!ok)throw Error('AO copy: '+label);}
  function replace(obj,key,fn) {
    const prev=Object.getOwnPropertyDescriptor(obj,key);
    undo.push(()=>prev ? Object.defineProperty(obj,key,prev) : delete obj[key]);
    obj[key]=fn;
  }
  let row;
  try {
    window.__qaSkipRender=true;
    g.menu.close(); await g.startMatch('tdm'); g.paused=false;
    q.god(); q.releaseAll(); q.place([31.5,.06,3.5],1.57,.25); q.sim(1.1);
    check(ao.enabled && g.started && !document.hidden && !gl.isContextLost(), 'expected active AO');
    const step=()=>{window.__qaSkipRender=false;try{g.update(1/15);}finally{window.__qaSkipRender=true;}};
    step();
    check(ao.configuration.transparencyAware && !gl.getError(), 'warm draw');
    const stage=ao.outputTargetInternal, quad=ao.effectCompositerQuad;
    const warmStage=!!r.properties.get(stage).__webglFramebuffer;
    const upscaling=R.upscaling, stamp=performance.now();
    undo.push(()=>{R.upscaling=upscaling; R.resize();});
    replace(performance,'now',()=>stamp);
    let mode, result, forced;
    const render=ao.render, mask=ao.renderTransparency, compose=quad.render, copy=ao.copyQuad.render;
    // Bypass the direct-composition condition only, not the earlier empty-mask change.
    // Restore transform reuse before entering N8AO's transparency masks.
    replace(ao,'render',function(...args) {
      const reuse=this.reuseWorld;
      check(reuse, 'expected adjacent world');
      forced=mode==='original';
      if(forced)this.reuseWorld=false;
      try {return render.apply(this,args);}
      finally {this.reuseWorld=reuse;}
    });
    replace(ao,'renderTransparency',function(...args) {
      if(forced)this.reuseWorld=true;
      return mask.apply(this,args);
    });
    replace(ao.copyQuad,'render',function(...args) {
      if(result) result.copies++;
      return copy.apply(this,args);
    });
    replace(quad,'render',function(...args) {
      if(!result)return compose.apply(this,args);
      check(r.getRenderTarget()===(forced?stage:R.composer.outputBuffer),'wrong composition target');
      result.compositions++;
      const u=quad.material.uniforms, old=u.transparencyDWTrueDepth.value;
      if(mode==='negative')u.transparencyDWTrueDepth.value=u.sceneDepth.value;
      try {return compose.apply(this,args);}
      finally {u.transparencyDWTrueDepth.value=old;}
    });
    function draw(kind){
      const calls=r.info.render.calls, tris=r.info.render.triangles;
      const row=result={copies:0,compositions:0};
      mode=kind;
      window.__qaSkipRender=false;
      try {R.render(0,0,true);}
      finally {window.__qaSkipRender=true; mode=null; result=null;}
      check(row.copies===Number(kind==='original') && row.compositions===1,'unexpected pass count '+JSON.stringify(row));
      check(!r.getRenderTarget() && ao.outputTargetInternal===stage,'target leaked');
      row.calls=r.info.render.calls-calls; row.tris=r.info.render.triangles-tris;
      row.data=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);
      gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,row.data);
      check(!gl.getError()&&!gl.isContextLost()&&row.data.some((v,i)=>i%4!==3 && v>0),'unreadable');
      return row;
    }
    function difference(a,b){
      let changed=0,max=0,above1=0,sum=0;
      for(let i=0;i<a.length;i+=4){
        const d=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]),Math.abs(a[i+3]-b[i+3]));
        if(d>0){changed++;sum+=d;if(d>1)above1++;max=Math.max(d,max);}
      }
      return {changed,max,above1,sum};
    }
    for (const [name,pos,yaw,pitch] of [
      ['entry',[31.5,.06,3.5],1.57,.25],['sky',[31.5,.06,3.5],1.57,1.29],
      ['horizon',[7,.08,-23.5],2.84,.02],['turn',[7,.08,-23.5],3.4,.23],
      ['floor',[3.7,.06,-8.3],2.7,-.78],['yard',[-5,.08,31.5],-.22,.25],
      ['edge',[-27.5,.07,-4.4],-1.93,.43],['return',[31.5,.06,3.5],1.57,.25]
    ]) {
      if(name==='floor'){R.upscaling='performance';R.resize();}
      if(name==='return'){R.upscaling=upscaling;R.resize();}
      row={name}; q.place(pos,yaw,pitch); q.sim(.2,1/15); step();
      const first=draw('direct'),original=draw('original'),repeat=draw('direct');
      row.size=[R.internalSize.w,R.internalSize.h];
      row.calls=[first.calls,original.calls,repeat.calls];
      row.tris=[first.tris,original.tris,repeat.tris];
      row.control=difference(first.data,repeat.data);
      row.diff=difference(first.data,original.data);
      if(name==='horizon')row.negative=difference(first.data,draw('negative').data);
      check(!gl.getError()&&!document.hidden,'draw failed at '+name);
      rows.push(row);
    }
    check(!warmStage, 'the private intermediate already has a framebuffer');
    check(rows.every(x => x.calls[0] === x.calls[2] && x.calls[0] + 1 === x.calls[1]), 'expected one saved draw');
    check(rows.every(x => x.tris[0] === x.tris[2] && x.tris[0] + 1 === x.tris[1]), 'expected one saved triangle');
    check(rows.every(x => !x.control.changed), 'direct repeats differ');
    // Removing a linear sample can affect rounding. Flag outliers and any
    // view with more than 0.1% of pixels changing by over one level.
    const limit = gl.drawingBufferWidth * gl.drawingBufferHeight / 1000;
    check(rows.every(x => x.diff.max <= 16 && x.diff.above1 <= limit), 'output difference exceeds tolerance');
    check(rows.some(x => x.negative?.changed), 'wrong depth did not alter the control');
    return {quality:R.features.name,output:[gl.drawingBufferWidth,gl.drawingBufferHeight],warmStage,rows,
      pixels:gl.drawingBufferWidth*gl.drawingBufferHeight*rows.length,negative:rows.find(x=>x.negative)?.negative,
      control:rows.reduce((a,x)=>a+x.control.changed,0),changed:rows.reduce((a,x)=>a+x.diff.changed,0),
      above1:rows.reduce((a,x)=>a+x.diff.above1,0),max:Math.max(...rows.map(x=>x.diff.max))};
  } finally {
    for(const revert of undo.reverse())revert();
    q.releaseAll();
    [window.__qaSkipRender,g.settings.godMode,g.paused]=saved;
  }
})()
