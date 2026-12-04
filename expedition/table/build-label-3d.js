import { makeBoard } from '../card-3d/card-geometry.js';

export function createBuildLabel(THREE, label) {
  if (!label) return undefined;
  const {x,y,width,height,angle,title,version,channel,short} = label;
  const canvas = document.createElement('canvas');
  canvas.width = width * 3;
  canvas.height = height * 3;
  const print = canvas.getContext('2d');
  if (!print) return undefined;
  print.scale(3,3);
  print.fillStyle = '#ead6a7';
  print.fillRect(0,0,width,height);
  print.strokeStyle = '#a78d58';
  print.strokeRect(2.5,2.5,width-5,height-5);
  print.strokeStyle = '#faf0ca';
  print.strokeRect(4.5,4.5,width-9,height-9);
  print.textBaseline = 'middle';
  print.fillStyle = '#44321a';
  print.font = 'bold 15px Georgia';
  print.fillText(title,14,20);
  print.font = '11px Georgia';
  print.fillText(`${version} · ${short}`,14,36);
  print.strokeStyle = label.public ? '#516642' : '#92623e';
  print.fillStyle = print.strokeStyle;
  print.font = 'bold 11px Georgia';
  const stamp = print.measureText(channel).width;
  const stampX = width - stamp - 38;
  print.strokeRect(stampX,17,stamp+14,21);
  print.fillText(channel,stampX+7,height/2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const board = makeBoard(THREE,{width,height,radius:2.6,seed:'build-label',irregularity:.22});
  const materials = [new THREE.MeshBasicMaterial({map:texture}),new THREE.MeshStandardMaterial({color:0xc6aa70})];
  const mesh = new THREE.Mesh(board,materials);
  mesh.name = 'package-archive-label';
  mesh.position.set(x+width/2,-y-height/2,.92);
  mesh.rotation.z = -angle*Math.PI/180;
  mesh.scale.z = 1.35;
  mesh.castShadow = true;
  return {mesh,dispose() {
    mesh.removeFromParent();
    board.dispose();
    materials.forEach(material => material.dispose());
    texture.dispose();
  }};
}
