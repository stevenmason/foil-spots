import * as THREE from 'three';

/* ============================== SCENE ============================== */
export const container=document.getElementById('scene');
export const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
/* adaptive quality: start at full pixel ratio; if a phone cannot hold
   frame while riding, step resolution (then water detail) down rather
   than letting the physics feel stutter. Never steps back up mid-run. */
export const MAX_PR=Math.min(window.devicePixelRatio||1,2);
export let curPR=MAX_PR;
renderer.setPixelRatio(curPR);
renderer.setSize(window.innerWidth,window.innerHeight);
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.PCFShadowMap;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.12;
renderer.outputColorSpace=THREE.SRGBColorSpace;
container.appendChild(renderer.domElement);

export const scene=new THREE.Scene();
export const FOG_COLOR=new THREE.Color(0x9fdcef);
scene.fog=new THREE.FogExp2(FOG_COLOR,0.0016);
export const camera=new THREE.PerspectiveCamera(62,window.innerWidth/window.innerHeight,0.1,2600);
camera.position.set(24,10,86);

export const hemi=new THREE.HemisphereLight(0xbfeaff,0x1a7a8c,0.95); scene.add(hemi);
export const sun=new THREE.DirectionalLight(0xfff2d8,2.4);
sun.position.set(-60,90,40); sun.castShadow=true;
sun.shadow.mapSize.set(1024,1024);
sun.shadow.camera.left=-55;sun.shadow.camera.right=55;
sun.shadow.camera.top=55;sun.shadow.camera.bottom=-55;
sun.shadow.camera.near=10;sun.shadow.camera.far=320;
sun.shadow.bias=-0.0006;
scene.add(sun); scene.add(sun.target);
export const fill=new THREE.DirectionalLight(0x9fd8ff,0.5); fill.position.set(70,30,-60); scene.add(fill);

/* sky dome */
export const sky=new THREE.Mesh(new THREE.SphereGeometry(2400,24,14),new THREE.ShaderMaterial({
  side:THREE.BackSide,depthWrite:false,fog:false,
  uniforms:{sunDir:{value:new THREE.Vector3(-0.45,0.62,0.3).normalize()},
    uStorm:{value:0},uSunset:{value:0},uParadise:{value:0}},
  vertexShader:'varying vec3 vDir; void main(){ vDir=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader:[
   'varying vec3 vDir; uniform vec3 sunDir; uniform float uStorm; uniform float uSunset; uniform float uParadise;',
   'void main(){',
   ' float h=clamp(vDir.y,-0.08,1.0);',
   ' vec3 horizon=vec3(0.78,0.93,0.97);',
   ' vec3 mid=vec3(0.30,0.72,0.92);',
   ' vec3 zen=vec3(0.08,0.45,0.82);',
   ' vec3 col=mix(horizon,mid,smoothstep(0.0,0.22,h));',
   ' col=mix(col,zen,smoothstep(0.2,0.75,h));',
   ' float s=max(dot(normalize(vDir),sunDir),0.0);',
   ' col+=vec3(1.0,0.85,0.55)*pow(s,240.0)*1.6;',
   ' col+=vec3(1.0,0.8,0.5)*pow(s,8.0)*0.16;',
   /* sunset reef: warm horizon, amber sun glow */
   ' vec3 sunsetCol=mix(vec3(0.99,0.62,0.38),vec3(0.45,0.42,0.72),smoothstep(0.0,0.55,h));',
   ' sunsetCol+=vec3(1.0,0.55,0.25)*pow(s,24.0)*0.85;',
   ' col=mix(col,sunsetCol,uSunset*0.85);',
   /* storm: slate sky, sun smothered */
   ' vec3 stormCol=mix(vec3(0.42,0.48,0.55),vec3(0.16,0.20,0.27),smoothstep(0.0,0.6,h));',
   ' col=mix(col,stormCol,uStorm*0.92);',
   /* paradise: clearer, warmer, lovelier — pale gold horizon into
      deep clean blue, sun glow a touch stronger */
   ' vec3 paradiseCol=mix(vec3(0.92,0.97,0.94),vec3(0.36,0.78,0.96),smoothstep(0.0,0.24,h));',
   ' paradiseCol=mix(paradiseCol,vec3(0.10,0.48,0.88),smoothstep(0.22,0.75,h));',
   ' paradiseCol+=vec3(1.0,0.82,0.50)*pow(s,24.0)*0.30;',
   ' col=mix(col,paradiseCol,uParadise*0.9);',
   ' gl_FragColor=vec4(col,1.0); }'].join('\n')
}));
scene.add(sky);
/** Cross-module setter: imported bindings are read-only in ESM. */
export function setCurPR(v: number): void { curPR = v; }
