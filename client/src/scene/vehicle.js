// TRIPZOVA hero scene (three.js, loaded only when the scene is allowed to run).
// The vehicle is a reduced copy of a CC BY 4.0 model with its own colours,
// textures, glass and cabin (credit on the About page and in
// public/travel/CREDITS.md). It illustrates the service; it is not a partner's
// vehicle and does not imply any link with the manufacturer.
import {
  BackSide,BoxGeometry,Color,DirectionalLight,Group,LatheGeometry,Mesh,MeshBasicMaterial,MeshPhysicalMaterial,
  NeutralToneMapping,PerspectiveCamera,PlaneGeometry,PMREMGenerator,Scene,ShaderMaterial,SphereGeometry,TextureLoader,
  TubeGeometry,Curve,Vector2,Vector3,WebGLRenderer,
} from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
// The plain JavaScript decoder: the site's CSP does not allow WebAssembly.
import {MeshoptDecoder} from './meshoptDecoder.js'

const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),mix=(a,b,t)=>a+(b-a)*t
const WHEEL={x:.766,y:.337,z:[1.447,-1.404],radius:.336}

const GROUND=`
varying vec3 w;uniform float drive;
float box(vec2 q,vec2 h,float r){vec2 d=abs(q)-h+r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;}
void main(){
  vec2 q=w.xz;float fade=smoothstep(6.2,2.6,length(q*vec2(.92,1.35)));
  float road=smoothstep(1.62,1.56,abs(q.y));
  float mark=smoothstep(.055,.04,abs(abs(q.y)-1.44))*smoothstep(.44,.5,abs(fract((q.x+drive)*.55)-.5)*1.8);
  vec3 c=mix(vec3(.80,.88,.87),vec3(.235,.29,.31),road);float a=.93*road*fade;
  c=mix(c,vec3(.98),mark*road);
  float s=exp(-pow(max(box(q,vec2(2.05,.62),.5),0.)*2.3,1.35));
  c=mix(c,vec3(.03,.06,.07),s*.86);a=max(a,s*.72);
  // kerb glow: the route itself, in brand teal
  float line=smoothstep(.05,.03,abs(abs(q.y)-1.6)),run=pow(.5+.5*sin((q.x+drive)*1.5),6.);
  c=mix(c,mix(vec3(.10,.55,.50),vec3(.45,.95,.87),run),line);a=max(a,line*fade);
  c=c/(c*.18+.86);gl_FragColor=vec4(c*a,a);
}`
const ARC=`
varying vec3 o;uniform float time;
void main(){float run=fract(o.x*.12-time*.22);vec3 c=mix(vec3(.16,.62,.57),vec3(1.),smoothstep(.86,1.,run)*.7);gl_FragColor=vec4(c*.95,.95);}`
const VERT='varying vec3 o,w;void main(){o=position;vec4 q=modelMatrix*vec4(position,1.);w=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}'

// Soft daylight studio used for reflections only.
function studio(renderer){
  const room=new Scene(),geo=new SphereGeometry(10,32,16)
  room.add(new Mesh(geo,new ShaderMaterial({side:BackSide,vertexShader:VERT,
    fragmentShader:'varying vec3 o;void main(){float y=normalize(o).y;vec3 c=mix(vec3(.12,.13,.135),vec3(.74,.78,.80),smoothstep(-.10,.06,y));c=mix(c,vec3(.97,1.,1.04),smoothstep(.05,.9,y));gl_FragColor=vec4(c,1.);}'})))
  const lamp=(size,at,power)=>{const m=new Mesh(new BoxGeometry(...size),new MeshBasicMaterial({color:new Color().setScalar(power)}));m.position.set(...at);m.lookAt(0,0,0);room.add(m)}
  lamp([9,2.2,.1],[0,7.5,2.5],14);lamp([12,.8,.1],[1,2.4,8],12);lamp([2.2,3,.1],[8,3.5,1],7);lamp([6,1,.1],[-3,3,-8],5)
  const pmrem=new PMREMGenerator(renderer),target=pmrem.fromScene(room,.015)
  pmrem.dispose();room.traverse(x=>{x.geometry?.dispose();x.material?.dispose()})
  return target
}
async function vehicle(model){
  const loader=new GLTFLoader()
  loader.setMeshoptDecoder(MeshoptDecoder)
  // Plain image loading: the default fetches blob: URLs, which the CSP refuses.
  loader.register(parser=>{parser.textureLoader=new TextureLoader(parser.options.manager);return {name:'tz-images'}})
  const {scene}=await loader.parseAsync(model,''),body=scene.getObjectByName('body'),wheel=scene.getObjectByName('wheel')
  if(!body||!wheel)throw Error('model')
  const car=new Group(),wheels=[]
  body.traverse(({material:m})=>{
    if(!m)return
    m.envMapIntensity=.8
    // Gloss black: a dark base with nearly all reflection from the clear coat.
    if(m.name==='paint'){m.color.set('#050607');m.roughness=.3;m.specularIntensity=.15;m.envMapIntensity=1.15}
    if(m.name==='glass')m.envMapIntensity=1.1
  })
  wheel.traverse(({material:m})=>{if(m)m.envMapIntensity=1.5})
  car.add(body)
  for(const z of WHEEL.z)for(const side of [1,-1]){
    const hub=new Group(),turn=new Group()
    turn.add(wheel.clone());hub.add(turn);hub.position.set(side*WHEEL.x-.005,WHEEL.y,z)
    if(side<0)hub.rotation.y=Math.PI
    car.add(hub);wheels.push([turn,side])
  }
  car.rotation.y=Math.PI/2 // the model faces +z, the road runs along +x
  return {car,wheels}
}
function free(root){
  root.traverse(x=>{
    x.geometry?.dispose()
    for(const m of [x.material].flat())if(m){for(const v of Object.values(m))if(v?.isTexture)v.dispose();m.dispose()}
  })
}

/** Starts the scene. Resolves to a stop function, or null when WebGL is unavailable. */
export async function start(canvas,{model,still=false,signal,onReady,onLost}={}){
  let renderer
  try{renderer=new WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'low-power',preserveDrawingBuffer:still,failIfMajorPerformanceCaveat:!still&&!globalThis.__tzSoftwareGL})}
  catch{return null}
  renderer.setClearColor(0,0);renderer.toneMapping=NeutralToneMapping;renderer.toneMappingExposure=1.05
  let loaded
  try{loaded=await vehicle(model)}catch(e){renderer.dispose();throw e}
  if(signal?.aborted){free(loaded.car);renderer.dispose();return null}
  const {car,wheels}=loaded,scene=new Scene(),env=studio(renderer),view=new PerspectiveCamera(.53*180/Math.PI,1,.5,40)
  scene.environment=env.texture
  const sun=new DirectionalLight('#fff6ea',1.6);sun.position.set(4,7,5);scene.add(sun,car)

  const flat=(fragmentShader,uniforms)=>new ShaderMaterial({vertexShader:VERT,fragmentShader,uniforms,transparent:true,premultipliedAlpha:true,depthWrite:false})
  const ground=new Mesh(new PlaneGeometry(14,8).rotateX(-Math.PI/2),flat(GROUND,{drive:{value:0}}));ground.renderOrder=-1
  // route arc from pickup to drop-off, a thin tube above the vehicle
  const arcAt=t=>new Vector3(mix(-3.6,2.15,t),.82+Math.sin(t*Math.PI)*1.75,-1.75)
  class Route extends Curve{getPoint(t){return arcAt(t)}}
  const arc=new Mesh(new TubeGeometry(new Route(),70,.018,8),flat(ARC,{time:{value:0}}))
  const gloss=color=>new MeshPhysicalMaterial({color,roughness:.35,clearcoat:1,clearcoatRoughness:.08})
  const outline=[[0,0],[.03,.055],[.06,.11],[.09,.165],[.12,.22],[.148,.275],[.17,.325],...Array.from({length:14},(_,i)=>{const a=-.35+i/13*(Math.PI/2+.35);return [Math.cos(a)*.19,.405+Math.sin(a)*.19]})]
  const pinShape=new LatheGeometry(outline.map(([x,y])=>new Vector2(Math.max(0,x),y)),32),ballShape=new SphereGeometry(.1,24,16),white=gloss('#ffffff')
  const pins=[[-3.6,'#2fb5a6'],[2.15,'#17263f']].map(([x,color])=>{
    const g=new Group(),pin=new Mesh(pinShape,gloss(color)),ball=new Mesh(ballShape,white)
    pin.scale.setScalar(1.25);ball.position.set(0,.5,.22);g.add(pin,ball);g.position.set(x,.05,-1.75);scene.add(g);return g
  })
  const dot=new Mesh(ballShape,gloss('#f59e24'));dot.scale.setScalar(.8)
  scene.add(ground,arc,dot)

  let yaw=0,target=0,lift=0,liftTo=0,drag=null,spin=0,raf=0,visible=false,clock=0,last=0,dead=false,ready=false
  const resize=()=>{
    const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(globalThis.devicePixelRatio||1,innerWidth<700?1.5:1.75)
    if(!w||!h)return false
    if(canvas.width!==Math.floor(w*dpr)||canvas.height!==Math.floor(h*dpr)){renderer.setPixelRatio(dpr);renderer.setSize(w,h,false);view.aspect=w/h;view.updateProjectionMatrix()}
    return true
  }
  function render(){
    if(!resize())return
    const enter=still?1:1-Math.pow(1-clamp(clock/1.5),3),drive=still?0:clock*1.5+(enter-1)*2.5
    yaw+=(target+spin-yaw)*.07;lift+=(liftTo-lift)*.07
    const a=-.62+yaw+(still?0:Math.sin(clock*.35)*.07)+Math.PI/2+.02,d=(view.aspect<1.25?12.2:10.4)*.86
    view.position.set(Math.sin(a)*d,2+lift,Math.cos(a)*d);view.lookAt(0,1.02,0)
    ground.material.uniforms.drive.value=drive;arc.material.uniforms.time.value=still?.6:clock
    car.position.set((enter-1)*3.4,still?.008:.008+Math.sin(clock*9)*.003,0)
    for(const [turn,side] of wheels)turn.rotation.x=side*drive/WHEEL.radius
    const float=still?0:Math.sin(clock*1.6)*.05
    pins[0].position.y=.05+float;pins[1].position.y=.05-float
    dot.position.copy(arcAt(still?.62:(clock*.13)%1))
    renderer.render(scene,view)
    if(!ready){ready=true;onReady?.()}
  }
  function frame(now){
    raf=0;if(!visible||dead)return
    if(!last)last=now
    clock+=Math.min(.05,(now-last)/1000);last=now;render()
    raf=requestAnimationFrame(frame)
  }
  const run=()=>{if(dead)return;if(still){render();return}if(visible&&!document.hidden&&!raf){last=0;raf=requestAnimationFrame(frame)}}
  // Render only while on screen and the tab is visible.
  const io=new IntersectionObserver(([e])=>{visible=e.isIntersecting;if(visible)run();else{cancelAnimationFrame(raf);raf=0}},{threshold:.02});io.observe(canvas)
  const ro=new ResizeObserver(()=>{if(still&&!dead)render()});ro.observe(canvas)
  const move=e=>{
    if(drag!=null){spin+=(e.clientX-drag)*.008;drag=e.clientX;return}
    const r=canvas.getBoundingClientRect();target=((e.clientX-r.left)/r.width-.5)*-.34;liftTo=((e.clientY-r.top)/r.height-.5)*.5
  }
  const down=e=>{if(e.pointerType==='mouse'){drag=e.clientX;canvas.setPointerCapture(e.pointerId)}},up=()=>{drag=null},leave=()=>{target=0;liftTo=0;drag=null}
  const lost=e=>{e.preventDefault();dead=true;cancelAnimationFrame(raf);onLost?.()}
  const pointer=still?[]:[['pointermove',move],['pointerdown',down],['pointerup',up],['pointerleave',leave]]
  for(const [n,fn] of pointer)canvas.addEventListener(n,fn)
  document.addEventListener('visibilitychange',run);canvas.addEventListener('webglcontextlost',lost)
  return ()=>{
    dead=true;cancelAnimationFrame(raf);io.disconnect();ro.disconnect();document.removeEventListener('visibilitychange',run)
    canvas.removeEventListener('webglcontextlost',lost)
    for(const [n,fn] of pointer)canvas.removeEventListener(n,fn)
    free(scene);env.dispose();renderer.dispose();renderer.forceContextLoss()
  }
}
