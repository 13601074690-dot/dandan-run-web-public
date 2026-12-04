import { CanvasTexture, LinearFilter, NoColorSpace } from 'three';

const INK = '#151515', PAPER = '#eee9dd', CUT = '#fffaf0', RED = '#e73122';
function random(seed: number): () => number {
  let n = seed >>> 0;
  return () => { n ^= n << 13; n ^= n >>> 17; n ^= n << 5; return (n >>> 0) / 4294967296; };
}
function texture(): CanvasTexture {
  const t = new CanvasTexture(document.createElement('canvas'));
  t.colorSpace = NoColorSpace; t.minFilter = t.magFilter = LinearFilter; t.generateMipmaps = false;
  return t;
}
function polygon(c: CanvasRenderingContext2D, points: number[][], color: string): void {
  c.beginPath(); points.forEach(([x,y],i)=>i ? c.lineTo(x,y) : c.moveTo(x,y)); c.closePath(); c.fillStyle=color; c.fill();
}
/** Ragged, dry-bristle impression; all marks are deterministic and original. */
function brush(c: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, color: string, seed: number): void {
  const rng=random(seed), p:number[][]=[];
  for(let i=0;i<=32;i++) p.push([x+width*i/32,y+(rng()-.5)*height*.12]);
  for(let i=32;i>=0;i--) p.push([x+width*i/32,y+height+(rng()-.5)*height*.12]);
  polygon(c,p,color);
  c.save();c.globalCompositeOperation='destination-out';
  for(let i=0;i<170;i++){
    c.globalAlpha=.15+rng()*.75;c.strokeStyle='#000';c.lineWidth=.5+rng()*height*.009;
    const sx=x+rng()*width,sy=y+rng()*height;
    c.beginPath();c.moveTo(sx,sy);c.lineTo(Math.min(x+width,sx+width*(.018+rng()*.14)),sy+(rng()-.5)*height*.025);c.stroke();
  }c.restore();
}

/** Partial type supports and extruded glyphs; the background is the real scene. */
export class PursuerIntro {
  plate=texture(); ribbon=texture(); title=texture();
  private key=''; private fontReady=false;
  constructor(){
    const font=new FontFace('PursuerTitle','url(/assets/fonts/KNBobohei-Pursuer.woff2)');
    void font.load().then(f=>{document.fonts.add(f);this.fontReady=true;}).catch(()=>{});
  }

  prepare(aspect:number,theme:'cream'|'dark'):void{
    const key=`${aspect.toFixed(4)}:${this.fontReady}:${theme}`;if(this.key===key)return;this.key=key;
    const phone=aspect<1,h=phone?1500:1000,w=Math.round(h*aspect),u=Math.min(w,h);
    if(this.plate.image.width!==w||this.plate.image.height!==h){
      this.plate.dispose();this.ribbon.dispose();this.title.dispose();
      this.plate=texture();this.ribbon=texture();this.title=texture();
    }
    const p=this.plate.image as HTMLCanvasElement,r=this.ribbon.image as HTMLCanvasElement,t=this.title.image as HTMLCanvasElement;
    p.width=r.width=t.width=w;p.height=r.height=h;t.height=h*2;
    const c=p.getContext('2d')!,b=r.getContext('2d')!,a=t.getContext('2d')!,rng=random(91729);
    c.fillStyle=PAPER;c.fillRect(0,0,w,h);
    for(let i=0;i<22000;i++){
      const x=rng()*w,y=rng()*h;c.fillStyle=i%3?INK:CUT;c.globalAlpha=.015+rng()*.045;
      c.fillRect(x,y,.3+rng()*2.1,.4+rng()*1.1);
    }c.globalAlpha=1;
    // A narrow support catches only the lower strokes, leaving the type exposed.
    b.save();b.translate(w*(phone?.56:.60),h*(phone?.54:.535));b.rotate(-.14);
    const bw=w*(phone?.40:.38),bh=h*(phone?.045:.065);
    polygon(b,[[u*.025,bh*.75],[bw*.92,-u*.006],[bw*1.04,bh*.35],[bw*.10,bh*1.28]],RED);
    brush(b,0,0,bw,bh,INK,314);
    b.restore();
    b.save();b.translate(w*.69,h*(phone?.42:.275));b.rotate(-.14);
    b.font=`${u*(phone?.041:.035)}px PursuerTitle,"KN Bobohei",sans-serif`;
    b.lineJoin='round';b.lineWidth=u*.006;b.strokeStyle=CUT;b.strokeText('追击者',0,0);
    b.fillStyle=INK;b.fillText('追击者',0,0);
    b.fillStyle=RED;b.fillRect(0,u*.012,u*.10,u*.007);b.restore();

    // Each title glyph has its own sheet in the two-row atlas and its own arrival.
    const letters=phone?[
      {s:'疾',x:w*.67,y:h*.49,size:u*.175,angle:-.11},
      {s:'风',x:w*.84,y:h*.525,size:u*.18,angle:.075},
    ]:[
      {s:'疾',x:w*.71,y:h*.48,size:u*.265,angle:-.13},
      {s:'风',x:w*.87,y:h*.455,size:u*.28,angle:.09},
    ];
    letters.forEach((letter,i)=>{
      a.save();a.translate(letter.x,letter.y+i*h);a.rotate(letter.angle);a.transform(1,0,-.10,1,0,0);
      const size=letter.size;
      a.textAlign='center';a.textBaseline='middle';a.font=`${size}px PursuerTitle,"KN Bobohei",sans-serif`;
      a.lineJoin='round';a.lineWidth=size*.062;a.strokeStyle=INK;a.fillStyle=INK;
      for(let depth=14;depth>=1;depth--){
        const dx=-depth*size*.006,dy=depth*size*.005;
        a.strokeText(letter.s,dx,dy);a.fillText(letter.s,dx,dy);
      }
      a.lineWidth=size*.027;a.strokeStyle=RED;a.strokeText(letter.s,-size*.028,size*.022);
      a.lineWidth=size*.035;a.strokeStyle=INK;a.strokeText(letter.s,0,0);
      a.fillStyle=CUT;a.fillText(letter.s,0,0);
      a.globalAlpha=.12;a.fillStyle=INK;a.globalCompositeOperation='source-atop';
      for(let j=0;j<45;j++)a.fillRect((rng()-.5)*size*.7,(rng()-.5)*size*.7,rng()*size*.012+.4,rng()*size*.003+.3);
      a.restore();
    });
    this.plate.needsUpdate=this.ribbon.needsUpdate=this.title.needsUpdate=true;
  }
}

/** Unit step response: an arrival, one overshoot, then a readable hold. */
export function introSpring(seconds:number,frequency=15,damping=.64):number{
  const t=Math.max(0,seconds),wd=frequency*Math.sqrt(1-damping*damping);
  return 1-Math.exp(-damping*frequency*t)*(Math.cos(wd*t)+damping*frequency/wd*Math.sin(wd*t));
}
