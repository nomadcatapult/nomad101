import { makeBoard } from '../card-3d/card-geometry.js';

export function createBuildLabel(THREE, label) {
  if (!label) return undefined;
  const {x,y,width,height,angle,bottom,elevation,title,subtitle,line,channel} = label;
  const canvas = document.createElement('canvas');
  canvas.width = width * 3;
  canvas.height = height * 3;
  const print = canvas.getContext('2d');
  if (!print) return undefined;
  print.scale(3,3);
  print.fillStyle = '#eadbb4';
  print.fillRect(0,0,width,height);
  let grain = 111;
  for (let speck = 0; speck < 3100; speck++) {
    grain = (Math.imul(grain,1664525)+1013904223) >>> 0;
    const dotX = (grain & 65535) / 65536 * width;
    const dotY = (grain >>> 16) / 65536 * height;
    print.fillStyle = speck % 2 ? '#47331d10' : '#fff8e129';
    print.fillRect(dotX,dotY,.6,.4);
  }
  print.strokeStyle = '#9c8056';
  print.strokeRect(2.5,2.5,width-5,height-5);
  print.strokeStyle = '#f8ebc8';
  print.strokeRect(5.5,5.5,width-11,height-11);
  print.textBaseline = 'middle';
  print.textAlign = 'center';
  print.fillStyle = '#302c22';
  print.font = 'bold 36px Georgia';
  print.fillText(title,width/2,32);
  print.font = '19px Georgia';
  print.fillText(subtitle,width/2,62,width-32);
  print.font = '13px monospace';
  const lineWidth = print.measureText(line).width;
  print.font = '600 12px system-ui';
  const stampWidth = print.measureText(channel).width+16;
  const groupWidth = lineWidth ? lineWidth+14+stampWidth : stampWidth;
  const start = (width-groupWidth)/2;
  const stampX = start+groupWidth-stampWidth;
  print.textAlign = 'left';
  print.strokeStyle = label.public ? '#516642' : '#825633';
  print.fillStyle = print.strokeStyle;
  print.strokeRect(stampX,80.5,stampWidth,20);
  print.fillText(channel,stampX+8,91);
  print.fillStyle = '#473b2a';
  print.font = '13px monospace';
  print.fillText(line,start,91);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const board = makeBoard(THREE,{width,height,radius:4.5,seed:'build-label',irregularity:.22});
  const materials = [new THREE.MeshBasicMaterial({map:texture}),new THREE.MeshStandardMaterial({color:0xb99b65,roughness:1})];
  const mesh = new THREE.Mesh(board,materials);
  mesh.name = 'package-archive-label';
  mesh.position.set(x+width/2,-y-height/2,(elevation+bottom)/2);
  mesh.rotation.z = -angle*Math.PI/180;
  mesh.scale.z = elevation-bottom;
  mesh.castShadow = true;
  return {mesh,dispose() {
    mesh.removeFromParent();
    board.dispose();
    materials.forEach(material => material.dispose());
    texture.dispose();
  }};
}
