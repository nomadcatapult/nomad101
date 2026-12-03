'use strict';

(() => {
  if (globalThis.NomadTableSurface) return;
  const radiansPerDegree = Math.PI / 180;

  function cardSurfaceAngles(card) {
    return {
      yaw: (card.angle ?? 0) * radiansPerDegree,
      tiltX: (card.tiltX ?? 0) * radiansPerDegree,
      tiltY: (card.tiltY ?? 0) * radiansPerDegree,
    };
  }

  /** A local point relative to the card's top center, in table X/right, Y/down, Z/up. */
  function cardSurfacePoint(card, {x, y, z = 0}) {
    const {yaw, tiltX, tiltY} = cardSurfaceAngles(card);
    const cosY = Math.cos(tiltY);
    const sinY = Math.sin(tiltY);
    const rotatedX = cosY * x + sinY * z;
    const depthAlongY = -sinY * x + cosY * z;
    const cosX = Math.cos(tiltX);
    const sinX = Math.sin(tiltX);
    const rotatedY = cosX * y - sinX * depthAlongY;
    const height = sinX * y + cosX * depthAlongY;
    const bearingX = Math.cos(yaw);
    const bearingY = Math.sin(yaw);
    const top = card.elevation ?? (card.bottom ?? .04) + (card.depth ?? 2.65);
    return {
      x: card.x + rotatedX * bearingX - rotatedY * bearingY,
      y: card.y + rotatedX * bearingY + rotatedY * bearingX,
      z: top + height,
    };
  }

  globalThis.NomadTableSurface = {cardSurfacePoint, cardSurfaceAngles};
})();
