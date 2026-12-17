import { useEffect, useRef } from 'react';

// Front edges in the source photograph's 1254px coordinate system.
// Each row defines the upper rim, lower rim and final vertical travel.
const plates = [
  [[[138,875],[162,908],[570,1132],[638,1140],[705,1129],[1092,900],[1110,862]],
   [[138,982],[166,1016],[569,1238],[638,1252],[707,1232],[1092,1003],[1110,970]], -306],
  [[[186,690],[196,708],[575,917],[639,930],[698,915],[1054,714],[1067,683]],
   [[186,733],[196,750],[575,961],[639,975],[698,962],[1054,752],[1067,728]], -132],
  [[[169,535],[194,571],[573,759],[637,771],[696,759],[1052,572],[1073,533]],
   [[169,634],[192,672],[573,863],[637,878],[696,863],[1052,670],[1073,636]], 0],
  [[[205,436],[222,450],[587,631],[635,638],[682,628],[1036,456],[1046,432]],
   [[205,449],[222,464],[587,646],[635,652],[682,641],[1036,468],[1046,446]], 116],
  [[[147,225],[179,265],[569,452],[632,463],[694,450],[1071,265],[1104,224]],
   [[147,309],[176,349],[569,529],[632,536],[694,523],[1071,345],[1104,305]], 265],
];
const size = 1254;
const clamp = n => Math.max(0, Math.min(1, n));

function makePlate(T, [rim, bottom], material) {
  const points = [], uv = [], indices = [];
  function vertex([x,y], height) {
    points.push(x-size/2, height, (y-rim[0][1]+height*0.8660254)*2);
    uv.push(x/size, 1-y/size);
  }
  // A 30 degree orthographic camera projects each machined edge onto its photo UV.
  const footprint = [...rim, [635, rim[0][1]-260]];
  const n = footprint.length;
  footprint.forEach(p => vertex(p,0));
  [...bottom,[635,bottom[0][1]-260]].forEach((p,i) =>
    vertex(p,(footprint[i][1]-p[1])/0.8660254));
  for(let i=0;i<n;i++) {
    const j=(i+1)%n;
    if(i<n-2) indices.push(n-1,i,j,n*2-1,j+n,i+n);
    indices.push(i,j,i+n,j,j+n,i+n);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  return new T.Mesh(geo,material);
}

export default function SensorAssembly() {
  const ref = useRef(null);
  useEffect(() => {
    const host = ref.current;
    const track = host.closest('.assembly-track');
    const image = host.querySelector('img');
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let cleanup, disposed = false;
    async function start() {
      if(motion.matches) return;
      const [T] = await Promise.all([import('three'),image.decode()]);
      if(disposed || motion.matches) return;
      const renderer = new T.WebGLRenderer({antialias:true});
      const scene = new T.Scene();
      const camera = new T.OrthographicCamera(-627,627,627,-627,1,6000);
      camera.position.set(0,1500,Math.sqrt(3)*1500);
      camera.lookAt(0,0,0);
      const map = new T.Texture(image);
      map.colorSpace = T.SRGBColorSpace;
      map.needsUpdate = true;
      const material = new T.MeshBasicMaterial({map,side:T.DoubleSide});
      const parts = plates.map(p => makePlate(T,p,material));
      scene.add(...parts);
      host.appendChild(renderer.domElement);
      let frame, progress = -1;
      function draw() {
        frame = null;
        const range = track.offsetHeight-track.firstElementChild.offsetHeight;
        const target = clamp(-track.getBoundingClientRect().top/Math.max(1,range));
        if(progress<0 || Math.abs(target-progress)<0.0005) progress=target;
        else {
          progress += (target-progress)*0.16;
          schedule();
        }
        parts.forEach((part,i)=>{
          const [rim,,travel] = plates[i];
          const t=clamp((progress-i*0.075)/0.7);
          const offset=travel*t*t*(3-2*t);
          part.position.set(0,(627-rim[0][1]-offset)/0.8660254,0);
        });
        camera.zoom=1+progress*0.12;
        camera.updateProjectionMatrix();
        renderer.render(scene,camera);
        renderer.domElement.style.opacity=String(clamp(progress*18));
      }
      function schedule(){ if(frame==null) frame=requestAnimationFrame(draw); }
      const observer = new ResizeObserver(()=>{
        renderer.setSize(Math.min(1500,Math.round(host.clientWidth*devicePixelRatio)),Math.min(1500,Math.round(host.clientWidth*devicePixelRatio)),false);
        schedule();
      });
      observer.observe(host);
      window.addEventListener('scroll',schedule,{passive:true});
      cleanup=()=>{
        observer.disconnect();
        window.removeEventListener('scroll',schedule);
        cancelAnimationFrame(frame);
        parts.forEach(p=>p.geometry.dispose());
        material.dispose();
        map.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
    }
    function update(){
      cleanup?.();
      cleanup=null;
      start().catch(()=>host.classList.add('static-sensor'));
    }
    update();
    motion.addEventListener('change',update);
    return ()=>{disposed=true;cleanup?.();motion.removeEventListener('change',update);};
  },[]);
  return <div className="hero-optics" ref={ref}>
    <img src={import.meta.env.BASE_URL + "optics.jpg"} alt="Optical sensor assembly with lens, frame, glass, circuit board and heat sink" width={size} height={size} fetchPriority="high" />
  </div>;
}
