// TRIPZOVA hero scene: an original, stylised people-carrier drawn in raw
// WebGL. No 3D library, no downloaded model, no textures: geometry is lofted
// from a side profile and the windows, lamps and trim are painted in the
// fragment shader. It illustrates the service; it is not a partner's vehicle.

const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),mix=(a,b,t)=>a+(b-a)*t
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)}

// Side profile, front of the vehicle at +x. Units are metres.
const TOP=[[-2.32,.98],[-2.27,1.22],[-2.14,1.5],[-1.94,1.68],[-1.5,1.755],[-.8,1.79],[0,1.785],[.45,1.72],[.78,1.56],[1.12,1.3],[1.38,1.13],[1.7,1.06],[2.02,.98],[2.22,.88],[2.32,.74]]
function top(x){
  if(x<=TOP[0][0])return TOP[0][1]
  for(let i=1;i<TOP.length;i++)if(x<=TOP[i][0]){
    const [x0,y0]=TOP[i-1],[x1,y1]=TOP[i],h=x1-x0,t=(x-x0)/h
    const slope=j=>{const a=TOP[Math.max(0,j-1)],b=TOP[Math.min(TOP.length-1,j+1)];return (b[1]-a[1])/(b[0]-a[0])}
    const m0=slope(i-1)*h,m1=slope(i)*h
    return (2*t**3-3*t*t+1)*y0+(t**3-2*t*t+t)*m0+(-2*t**3+3*t*t)*y1+(t**3-t*t)*m1
  }
  return TOP.at(-1)[1]
}
function ring(x,shrink,n){
  const t=top(x),plan=Math.pow(Math.max(0,1-Math.pow(Math.abs(x)/2.5,7)),.5)
  const w=.915*mix(.62,1,plan)*(plan<.2?mix(.7,1,plan/.2):1)
  const bottom=.24+.12*smooth(1.75,2.32,Math.abs(x))
  const belt=Math.min(1.04-.02*x,t-.05),cabin=smooth(.06,.55,t-belt)
  const roof=mix(w*.9,.655,cabin)
  const pts=[[0,bottom],[w*.8,bottom],[w*.955,bottom+.07],[w*.985,.5],[w,.74],[w*.985,belt-.07],[mix(w*.95,w*.93,cabin),belt+.015],[mix(w*.94,mix(w*.93,roof,.55),cabin),mix(belt+.025,mix(belt,t,.55),cabin)],[roof,t-mix(.03,.09,cabin)],[roof*.8,t-mix(.008,.022,cabin)],[0,t]]
  const out=[]
  for(let i=0;i<=n;i++){
    const u=i/n*(pts.length-1),k=Math.min(pts.length-2,Math.floor(u)),f=u-k
    const p=j=>pts[clamp(j,0,pts.length-1)],c=a=>{
      const [p0,p1,p2,p3]=[p(k-1)[a],p(k)[a],p(k+1)[a],p(k+2)[a]]
      return .5*(2*p1+(p2-p0)*f+(2*p0-5*p1+4*p2-p3)*f*f+(3*p1-p0-3*p2+p3)*f**3)
    }
    const z=Math.max(0,c(0)),y=c(1),mid=mix(bottom,t,.5)
    out.push([z*shrink,mid+(y-mid)*mix(.86,1,shrink)*(shrink<.2?shrink/.2:1)])
  }
  return out
}
function body(){
  const S=96,N=44,rows=[]
  for(let i=-5;i<=S+5;i++){
    const e=i<0?-i:i>S?i-S:0,x=mix(-2.32,2.32,clamp(i/S)),a=e/5*Math.PI/2
    const half=ring(x,e?Math.cos(a):1,N),ox=x+Math.sign(x)*Math.sin(a)*.075
    const loop=[...half.map(([z,y])=>[ox,y,z]),...half.slice(1,-1).reverse().map(([z,y])=>[ox,y,-z])]
    rows.push(loop)
  }
  return grid(rows,true)
}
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
attribute vec3 p;attribute vec3 n;uniform mat4 vp,model;varying vec3 o,w,nn,on;
void main(){o=p;on=n;vec4 q=model*vec4(p,1.);w=q.xyz;nn=mat3(model)*n;gl_Position=vp*q;}`
const FRAG=`
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec3 o,w,nn,on;uniform vec3 eye;uniform float kind,time,drive;uniform vec3 tint;
float box(vec2 q,vec2 c,vec2 h,float r){vec2 d=abs(q-c)-h+r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;}
float inside(float d,float s){return 1.-smoothstep(-s,s,d);}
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
    float side=smoothstep(.42,.6,abs(on.z)/length(on));vec2 q=o.xy;float s=.007;
    // painted regions
    float roofLine=1.70-.055*q.x*q.x-.03*smoothstep(0.,.9,q.x);
    float belt=1.075-.02*q.x;
    float glassBand=smoothstep(-s,s,q.y-belt)*smoothstep(-s,s,roofLine-q.y);
    float front=smoothstep(-s,s,(1.24-(q.y-1.0)*1.02)-q.x),rear=smoothstep(-s,s,q.x+2.03-(q.y-1.05)*.28);
    float pillar=max(max(inside(abs(q.x-.02)-.035,s),inside(abs(q.x+1.02)-.04,s)),inside(abs(q.x-.80+(q.y-1.05)*.2)-.012,s));
    float glass=side*glassBand*front*rear*(1.-pillar);
    float trim=side*pillar*glassBand*front*rear;
    // windscreen and tailgate glass, by position on the sloping surface
    float ws=(1.-side)*smoothstep(.60,.63,q.x)*smoothstep(1.35,1.32,q.x)*smoothstep(.745,.725,abs(o.z)+(q.y-1.1)*.17);
    float rw=(1.-side)*smoothstep(-1.99,-2.02,q.x)*smoothstep(1.14,1.16,q.y)*smoothstep(1.60,1.58,q.y)*smoothstep(.72,.70,abs(o.z)+(q.y-1.1)*.12);
    glass=max(glass,max(ws,rw));
    // seams, handles, sill
    float seam=0.;
    seam=max(seam,inside(abs(q.x-.06)-.005,.004));seam=max(seam,inside(abs(q.x+.98)-.005,.004));seam=max(seam,inside(abs(q.x-1.03)-.005,.004));
    seam*=side*step(.42,q.y)*step(q.y,belt);
    float handle=side*max(inside(box(q,vec2(-.12,.93),vec2(.095,.017),.015),.004),inside(box(q,vec2(-1.17,.95),vec2(.095,.017),.015),.004));
    float crease=side*inside(abs(q.y-(.80-.012*q.x))-.012,.012);
    float cladding=smoothstep(.375,.365,q.y);
    // wheel arches
    float ar=min(length(q-vec2(1.42,.36)),length(q-vec2(-1.36,.36)));
    float arch=smoothstep(.405,.397,ar)*step(.3,abs(o.z)),lip=smoothstep(.44,.432,ar)*step(.5,abs(o.z));
    vec3 paint=tint*(.30+.62*dif)+tint*env*.38;
    paint=mix(paint,env,.10+.62*f);paint+=pow(max(dot(N,H),0.),90.)*.9;
    c=paint*(1.-.10*crease);
    c=mix(c,vec3(.10,.13,.14)+env*.10,max(cladding,lip));
    c=mix(c,vec3(.03,.05,.05),seam*.8);
    c=mix(c,vec3(.82,.88,.88)*(.5+.5*env),handle);
    vec3 g=vec3(.035,.075,.085)+env*(.22+.6*f)+vec3(.02,.06,.06)*smoothstep(1.05,1.7,q.y);
    c=mix(c,vec3(.05,.07,.08)+env*.1,trim);c=mix(c,g,glass);
    float chrome=side*inside(abs(q.y-belt)-.010,.005)*front*rear;c=mix(c,env*.95,chrome);
    // front lamps, grille, plate
    float fr=smoothstep(1.93,1.98,q.x);vec2 fz=vec2(abs(o.z),q.y);
    float lamp=fr*inside(box(fz+vec2(0.,(abs(o.z)-.6)*-.10),vec2(.60,.80),vec2(.21,.052),.045),.006);
    float grille=smoothstep(2.18,2.2,q.x)*inside(box(fz,vec2(0.,.60),vec2(.44,.105),.06),.006);
    float bars=.5+.5*sin(q.y*170.);
    c=mix(c,vec3(.045,.06,.065)+.10*bars*env,grille);
    float led=lamp*inside(abs(q.y-.775-(abs(o.z)-.6)*.10)-.010,.005);
    c=mix(c,vec3(.72,.82,.84)*env+.12,lamp);c=mix(c,vec3(1.,1.,.96)*1.15,led);
    float plate=smoothstep(2.2,2.22,q.x)*inside(box(fz,vec2(0.,.415),vec2(.235,.05),.012),.005);c=mix(c,vec3(.95),plate);
    float tl=smoothstep(-2.02,-2.08,q.x)*inside(box(fz,vec2(.70,1.0),vec2(.13,.13),.05),.008);
    c=mix(c,vec3(.72,.06,.07)*(.6+.5*env)+vec3(.16,0.,0.),tl);
    float bar=smoothstep(-2.02,-2.1,q.x)*inside(box(fz,vec2(0.,1.02),vec2(.6,.02),.012),.006);c=mix(c,env*.9,bar);
    c=mix(c,vec3(.015,.02,.022),arch);
    c*=mix(.55,1.,smoothstep(.2,.62,w.y));
  }else if(kind<1.5){
    // wheel: tyre, machined rim and spokes, rotating with the road
    float r=length(o.xy),an=atan(o.y,o.x)+0.;
    vec3 rubber=vec3(.045,.052,.055)+env*.05+dif*.03;
    float sp=abs(fract(an/6.28318*5.)-.5)*2.;
    float twin=abs(sp-.62);
    float spoke=smoothstep(.30,.22,twin*(.55+r*1.7))*smoothstep(.262,.255,r);
    float rim=smoothstep(.262,.266,r)*smoothstep(.285,.281,r)+smoothstep(.062,.056,r);
    vec3 metal=env*.78+dif*.22;
    c=mix(vec3(.02,.026,.028),metal,clamp(spoke+rim,0.,1.));c=mix(c,rubber,smoothstep(.281,.287,r));
    c=mix(c,vec3(.03,.43,.40)*(.5+env*.5),smoothstep(.034,.03,r));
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

/** Starts the scene on a canvas. Returns null when WebGL is unavailable. */
export function start(canvas,{still=false,onReady,onLost}={}){
  const gl=canvas.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:true,powerPreference:'low-power',failIfMajorPerformanceCaveat:!still&&!globalThis.__tzSoftwareGL})
  if(!gl)return null
  const shader=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s}
  const prog=gl.createProgram()
  try{
    gl.attachShader(prog,shader(gl.VERTEX_SHADER,VERT));gl.attachShader(prog,shader(gl.FRAGMENT_SHADER,FRAG));gl.linkProgram(prog)
    if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error('link')
  }catch(e){if(globalThis.__tzSoftwareGL)console.warn(e.message);return null}
  gl.useProgram(prog)
  const at=n=>gl.getAttribLocation(prog,n),un=Object.fromEntries(['vp','model','eye','kind','time','drive','tint'].map(n=>[n,gl.getUniformLocation(prog,n)]))
  const buffer=(target,data)=>{const b=gl.createBuffer();gl.bindBuffer(target,b);gl.bufferData(target,data,gl.STATIC_DRAW);return b}
  const mesh=g=>({p:buffer(gl.ARRAY_BUFFER,g.pos),n:buffer(gl.ARRAY_BUFFER,g.nor),i:buffer(gl.ELEMENT_ARRAY_BUFFER,g.idx),count:g.idx.length})
  const car=mesh(body())
  const wheel=mesh(lathe([[0,.03],[.05,.035],[.06,.012],[.25,-.012],[.268,.03],[.285,.035],[.31,.045],[.342,.03],[.355,-.02],[.355,-.17],[.335,-.21],[.2,-.21]],56))
  const mirror=mesh(lathe([[0,-.11],[.05,-.1],[.082,-.05],[.088,0],[.08,.06],[.05,.1],[0,.11]],20))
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
    gl.bindBuffer(gl.ARRAY_BUFFER,m.p);gl.enableVertexAttribArray(at('p'));gl.vertexAttribPointer(at('p'),3,gl.FLOAT,false,0,0)
    gl.bindBuffer(gl.ARRAY_BUFFER,m.n);gl.enableVertexAttribArray(at('n'));gl.vertexAttribPointer(at('n'),3,gl.FLOAT,false,0,0)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,m.i);gl.drawElements(gl.TRIANGLES,m.count,gl.UNSIGNED_SHORT,0)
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
    for(const [x,z] of [[1.42,.875],[-1.36,.875],[1.42,-.875],[-1.36,-.875]])draw(wheel,1,z>0?place(x+cx,.355,z+.045,0,-drive/.355):place(x+cx,.355,z-.045,Math.PI,drive/.355))
    const teal=[.035,.47,.43]
    draw(car,0,place(cx,.03+bob,0),teal)
    for(const z of [1,-1])draw(mirror,3,place(.93+cx,1.13+bob,z*.98,0,0),teal)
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
