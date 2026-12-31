// TRIPZOVA hero scene, drawn in raw WebGL with no 3D library. The vehicle is a
// reduced, exterior-only copy of a CC BY 4.0 model (credit on the About page
// and in public/travel/CREDITS.md). It illustrates the service; it is not a
// partner's vehicle and does not imply any link with the manufacturer.

const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),mix=(a,b,t)=>a+(b-a)*t


function lathe(profile,segments,axis='z'){
  const rows=[]
  for(let i=0;i<=segments;i++){
    const a=i/segments*Math.PI*2,c=Math.cos(a),s=Math.sin(a)
    rows.push(profile.map(([r,h])=>axis==='z'?[r*c,r*s,h]:[r*c,h,r*s]))
  }
  return grid(rows,false)
}
// Grid to indexed triangles with area-weighted smooth normals.
function grid(rows,closed){
  const m=rows[0].length,pos=rows.flat(2),idx=[],nor=new Float32Array(pos.length)
  for(let i=0;i<rows.length-1;i++)for(let j=0;j<(closed?m:m-1);j++){
    const a=i*m+j,b=i*m+(j+1)%m,c=a+m,d=b+m;idx.push(a,b,c,b,d,c)
  }
  for(let i=0;i<idx.length;i+=3){
    const [a,b,c]=[idx[i]*3,idx[i+1]*3,idx[i+2]*3]
    const u=[0,1,2].map(k=>pos[b+k]-pos[a+k]),v=[0,1,2].map(k=>pos[c+k]-pos[a+k])
    const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]]
    for(const q of [a,b,c])for(let k=0;k<3;k++)nor[q+k]+=n[k]
  }
  if(!closed){ // weld the lathe seam
    const last=(rows.length-1)*m
    for(let j=0;j<m;j++)for(let k=0;k<3;k++){const s=nor[j*3+k]+nor[(last+j)*3+k];nor[j*3+k]=nor[(last+j)*3+k]=s}
  }
  return {pos:new Float32Array(pos),nor,idx:new Uint16Array(idx)}
}

const VERT=`
attribute vec3 p;attribute vec3 n;attribute vec4 c;uniform mat4 vp,model;varying vec3 o,w,nn;varying vec4 col;
void main(){o=p;col=c;vec4 q=model*vec4(p,1.);w=q.xyz;nn=mat3(model)*n;gl_Position=vp*q;}`
const FRAG=`
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec3 o,w,nn;varying vec4 col;uniform vec3 eye;uniform float kind,time,drive;uniform vec3 tint;
float box(vec2 q,vec2 c,vec2 h,float r){vec2 d=abs(q-c)-h+r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;}
vec3 studio(vec3 d){
  float up=d.y;
  vec3 c=mix(vec3(.62,.70,.70),vec3(.86,.93,.93),smoothstep(-.1,.5,up));
  c=mix(c,vec3(.30,.40,.40),smoothstep(0.,-.35,up));
  c+=vec3(1.05)*smoothstep(.62,.74,up)*smoothstep(1.,.86,up)*smoothstep(.95,.5,abs(d.x));
  c+=vec3(.55)*smoothstep(.16,.2,up)*smoothstep(.40,.34,up)*smoothstep(-.9,.2,d.x+d.z*.4);
  c+=vec3(.35,.22,.08)*pow(max(dot(d,normalize(vec3(-.8,.25,-.5))),0.),6.);
  return c;
}
void main(){
  vec3 N=normalize(nn),V=normalize(eye-w);if(dot(N,V)<0.)N=-N;
  vec3 L=normalize(vec3(.45,1.,.55)),R=reflect(-V,N),H=normalize(L+V);
  float f=pow(1.-max(dot(N,V),0.),4.),dif=max(dot(N,L),0.);
  vec3 env=studio(R),c;float a=1.;
  if(kind<.5){
    // vehicle: vertex colour, with the material class in alpha
    // 0 paint, .2 glass, .4 bright metal, .6 matte trim, .8 gloss, 1 rear lamp
    float m=col.a*5.;vec3 k=col.rgb;
    if(m<.5){
      c=tint*(.34+.58*dif)+tint*env*.34;c=mix(c,env,.08+.55*f);c+=pow(max(dot(N,H),0.),90.)*.8;
    }else if(m<1.5)c=vec3(.03,.06,.07)+env*(.17+.6*f);
    else if(m<2.5)c=k*(.18+.95*env)+pow(max(dot(N,H),0.),40.)*.3;
    else if(m<3.5)c=k*(.35+.65*dif)+vec3(.018,.022,.024)+env*.05;
    else if(m<4.5)c=k*(.45+.5*dif)+env*(.08+.4*f);
    else c=k*(.75+.4*dif)+env*(.1+.45*f);
    c*=mix(.45,1.,smoothstep(.12,.6,w.y));
  }else if(kind<2.5){
    // ground: contact shadow, road and moving lane marks, faded to nothing
    vec2 q=w.xz;float fade=smoothstep(6.2,2.6,length(q*vec2(.92,1.35)));
    float road=smoothstep(1.62,1.56,abs(q.y));
    float edge=smoothstep(.03,.012,abs(abs(q.y)-1.44));
    float dash=smoothstep(.03,.015,abs(q.y-1.92))*0.;
    float mark=smoothstep(.055,.04,abs(abs(q.y)-1.44))*smoothstep(.44,.5,abs(fract((q.x+drive)*.55)-.5)*2.*.9);
    c=mix(vec3(.80,.88,.87),vec3(.235,.29,.31),road);a=mix(.0,.93,road)*fade;
    c=mix(c,vec3(.98),mark*road);
    float sh=box(q,vec2(0.),vec2(2.05,.62),.5);float s=exp(-pow(max(sh,0.)*2.3,1.35));
    c=mix(c,vec3(.03,.06,.07),s*.86);a=max(a,s*.72);
    // side kerb glow: the route itself, in brand teal
    float line=smoothstep(.05,.03,abs(abs(q.y)-1.6));float run=pow(.5+.5*sin((q.x+drive)*1.5),6.);
    c=mix(c,mix(vec3(.10,.55,.50),vec3(.45,.95,.87),run),line);a=max(a,line*fade);
  }else if(kind<3.5){
    c=tint*(.42+.62*dif)+env*(.12+.5*f)+pow(max(dot(N,H),0.),60.)*.7;
  }else{
    float run=fract(o.x*.12-time*.22);c=mix(tint,vec3(1.),smoothstep(.86,1.,run)*.7);a=.95;
  }
  c=c/(c*.18+.86);gl_FragColor=vec4(c*a,a);
}`

const mul=(a,b)=>{const o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)for(let k=0;k<4;k++)o[c*4+r]+=a[k*4+r]*b[c*4+k];return o}
const place=(x,y,z,ry=0,rz=0,s=1)=>{const c=Math.cos(ry),n=Math.sin(ry),d=Math.cos(rz),e=Math.sin(rz);return new Float32Array([c*d*s,e*s,-n*d*s,0,-c*e*s,d*s,n*e*s,0,n*s,0,c*s,0,x,y,z,1])}
function camera(eye,at,fov,aspect){
  const sub=(a,b)=>a.map((v,i)=>v-b[i]),norm=v=>{const l=Math.hypot(...v);return v.map(n=>n/l)}
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
  const z=norm(sub(eye,at)),x=norm(cross([0,1,0],z)),y=cross(z,x),f=1/Math.tan(fov/2),near=.5,far=40
  return mul(new Float32Array([f/aspect,0,0,0,0,f,0,0,0,0,(far+near)/(near-far),-1,0,0,2*far*near/(near-far),0]),
    new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1]))
}

/** Splits the packed model file: header, then vertices and indices for body and wheel. */
function unpack(buffer){
  const [bv,bi,wv,wi]=new Uint32Array(buffer,0,4),at=16+(bv+wv)*16
  if(at+(bi+wi)*4!==buffer.byteLength)throw Error('model')
  return [[16,bv,at,bi],[16+bv*16,wv,at+bi*4,wi]].map(([v,n,i,m])=>({packed:new Uint8Array(buffer,v,n*16),idx:new Uint32Array(buffer,i,m)}))
}
const SCALE=2.6 // metres covered by the packed 16-bit positions

/** Starts the scene on a canvas. Returns null when WebGL is unavailable. */
export function start(canvas,{model,paint=[.80,.84,.85],still=false,onReady,onLost}={}){
  const gl=canvas.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:true,powerPreference:'low-power',failIfMajorPerformanceCaveat:!still&&!globalThis.__tzSoftwareGL})
  if(!gl||!gl.getExtension('OES_element_index_uint'))return null
  const shader=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s}
  const prog=gl.createProgram()
  try{
    gl.attachShader(prog,shader(gl.VERTEX_SHADER,VERT));gl.attachShader(prog,shader(gl.FRAGMENT_SHADER,FRAG));gl.linkProgram(prog)
    if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error('link')
  }catch(e){if(globalThis.__tzSoftwareGL)console.warn(e.message);return null}
  gl.useProgram(prog)
  const at=Object.fromEntries(['p','n','c'].map(n=>[n,gl.getAttribLocation(prog,n)])),un=Object.fromEntries(['vp','model','eye','kind','time','drive','tint'].map(n=>[n,gl.getUniformLocation(prog,n)]))
  const buffer=(target,data)=>{const b=gl.createBuffer();gl.bindBuffer(target,b);gl.bufferData(target,data,gl.STATIC_DRAW);return b}
  const mesh=g=>({p:buffer(gl.ARRAY_BUFFER,g.pos),n:buffer(gl.ARRAY_BUFFER,g.nor),i:buffer(gl.ELEMENT_ARRAY_BUFFER,g.idx),count:g.idx.length})
  const model3d=g=>({v:buffer(gl.ARRAY_BUFFER,g.packed),i:buffer(gl.ELEMENT_ARRAY_BUFFER,g.idx),count:g.idx.length})
  const [car,wheel]=unpack(model).map(model3d)
  const pin=mesh(lathe([[0,0],[.03,.055],[.06,.11],[.09,.165],[.12,.22],[.148,.275],[.17,.325],...Array.from({length:14},(_,i)=>{const a=-.35+i/13*(Math.PI/2+.35);return [Math.cos(a)*.19,.405+Math.sin(a)*.19]})],32,'y'))
  const ball=mesh(lathe(Array.from({length:13},(_,i)=>{const a=i/12*Math.PI;return [Math.sin(a)*.1,-Math.cos(a)*.1]}),24,'y'))
  const ground=mesh(grid([[[-7,0,-4],[-7,0,4]],[[7,0,-4],[7,0,4]]],false))
  // route arc from pickup to drop-off, a thin tube above the vehicle
  const arcAt=t=>[mix(-3.6,2.15,t),.82+Math.sin(t*Math.PI)*1.75,-1.75]
  const tube=[];for(let i=0;i<=70;i++){const [x,y,z]=arcAt(i/70),a=Math.atan2(Math.cos(i/70*Math.PI)*1.75*Math.PI,5.9);tube.push(Array.from({length:9},(_,j)=>{const b=j/8*Math.PI*2,r=.018;return [x-Math.sin(a)*Math.cos(b)*r,y+Math.cos(a)*Math.cos(b)*r,z+Math.sin(b)*r]}))}
  const arc=mesh(grid(tube,false))
  gl.enable(gl.DEPTH_TEST);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);gl.clearColor(0,0,0,0)

  let yaw=0,target=0,lift=0,liftTo=0,drag=null,spin=0,raf=0,visible=false,born=0,clock=0,last=0,dead=false,ready=false
  const resize=()=>{
    const dpr=Math.min(globalThis.devicePixelRatio||1,innerWidth<700?1.5:1.75),w=Math.round(canvas.clientWidth*dpr),h=Math.round(canvas.clientHeight*dpr)
    if(w&&h&&(canvas.width!==w||canvas.height!==h)){canvas.width=w;canvas.height=h}
  }
  function draw(m,kind,model,tint=[0,0,0]){
    gl.uniform1f(un.kind,kind);gl.uniformMatrix4fv(un.model,false,model);gl.uniform3fv(un.tint,tint)
    const attr=(name,size,type,norm,stride,offset)=>{gl.enableVertexAttribArray(at[name]);gl.vertexAttribPointer(at[name],size,type,norm,stride,offset)}
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,m.i)
    if(m.v){
      gl.bindBuffer(gl.ARRAY_BUFFER,m.v);attr('p',3,gl.SHORT,true,16,0);attr('n',3,gl.BYTE,true,16,8);attr('c',4,gl.UNSIGNED_BYTE,true,16,12)
      gl.drawElements(gl.TRIANGLES,m.count,gl.UNSIGNED_INT,0);return
    }
    gl.bindBuffer(gl.ARRAY_BUFFER,m.p);attr('p',3,gl.FLOAT,false,0,0)
    gl.bindBuffer(gl.ARRAY_BUFFER,m.n);attr('n',3,gl.FLOAT,false,0,0);gl.disableVertexAttribArray(at.c)
    gl.drawElements(gl.TRIANGLES,m.count,gl.UNSIGNED_SHORT,0)
  }
  function render(){
    resize();if(!canvas.width)return
    const enter=still?1:1-Math.pow(1-clamp(clock/1.5),3),drive=still?0:clock*1.5+(enter-1)*2.5
    yaw+=(target+spin-yaw)*.07;lift+=(liftTo-lift)*.07
    const a=-.62+yaw+(still?0:Math.sin(clock*.35)*.07),aspect=canvas.width/canvas.height,d=(aspect<1.25?12.2:10.4)
    const eye=[Math.sin(a+Math.PI/2+.02)*d*.86,2.0+lift,Math.cos(a+Math.PI/2+.02)*d*.86]
    const eyeP=[eye[0],eye[1],Math.abs(eye[2])<.01?.01:eye[2]]
    gl.viewport(0,0,canvas.width,canvas.height);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
    gl.uniformMatrix4fv(un.vp,false,camera(eyeP,[0,1.02,0],.53,aspect));gl.uniform3fv(un.eye,eyeP);gl.uniform1f(un.time,still?.6:clock);gl.uniform1f(un.drive,drive)
    gl.depthMask(false);draw(ground,2,place(0,0,0));gl.depthMask(true)
    const cx=(enter-1)*3.4,bob=still?0:Math.sin(clock*9)*.004
    for(const x of [1.447,-1.404])for(const side of [1,-1])
      draw(wheel,0,place(x+cx,.337,side*.766,side>0?Math.PI:0,side*drive/.336,SCALE),paint)
    draw(car,0,place(cx,.008+bob,0,0,0,SCALE),paint)
    const float=still?0:Math.sin(clock*1.6)*.05
    draw(pin,3,place(-3.6,.05+float,-1.75,0,0,1.25),[.22,.73,.68]);draw(ball,3,place(-3.6,.55+float,-1.53),[1,1,1])
    draw(pin,3,place(2.15,.05-float,-1.75,0,0,1.25),[.10,.15,.25]);draw(ball,3,place(2.15,.55-float,-1.53),[1,1,1])
    draw(arc,4,place(0,0,0),[.16,.62,.57])
    const [tx,ty,tz]=arcAt(still?.62:(clock*.13)%1);draw(ball,3,place(tx,ty-.0,tz,0,0,.8),[.96,.62,.14])
    if(!ready){ready=true;onReady?.()}
  }
  function frame(now){
    raf=0;if(!visible||dead)return
    if(!last)last=now;clock+=Math.min(.05,(now-last)/1000);last=now;render()
    raf=requestAnimationFrame(frame)
  }
  const run=()=>{if(still){render();return}if(visible&&!document.hidden&&!raf&&!dead){last=0;raf=requestAnimationFrame(frame)}}
  // Render only while on screen and the tab is visible.
  const io=new IntersectionObserver(([e])=>{visible=e.isIntersecting;if(visible)run();else{cancelAnimationFrame(raf);raf=0}},{threshold:.02});io.observe(canvas)
  const ro=new ResizeObserver(()=>{if(still)render()});ro.observe(canvas)
  const move=e=>{
    if(drag!=null){spin+=(e.clientX-drag)*.008;drag=e.clientX;return}
    const r=canvas.getBoundingClientRect();target=((e.clientX-r.left)/r.width-.5)*-.34;liftTo=((e.clientY-r.top)/r.height-.5)*.5
  }
  const down=e=>{if(e.pointerType==='mouse'){drag=e.clientX;canvas.setPointerCapture(e.pointerId)}},up=()=>{drag=null},leave=()=>{target=0;liftTo=0;drag=null}
  const lost=e=>{e.preventDefault();dead=true;cancelAnimationFrame(raf);onLost?.()}
  if(!still){canvas.addEventListener('pointermove',move);canvas.addEventListener('pointerdown',down);canvas.addEventListener('pointerup',up);canvas.addEventListener('pointerleave',leave)}
  document.addEventListener('visibilitychange',run);canvas.addEventListener('webglcontextlost',lost)
  return ()=>{
    dead=true;cancelAnimationFrame(raf);io.disconnect();ro.disconnect();document.removeEventListener('visibilitychange',run)
    canvas.removeEventListener('webglcontextlost',lost)
    for(const [n,fn] of [['pointermove',move],['pointerdown',down],['pointerup',up],['pointerleave',leave]])canvas.removeEventListener(n,fn)
    gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}
