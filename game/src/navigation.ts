/* Navigation arrows — pure maths, unit tested.
 *
 * Heading convention everywhere in the game: a heading/bearing angle
 * h points along (sin h, cos h) in world XZ, i.e. h = atan2(dx, dz).
 * With -Z north and +X east that gives south 0, east +PI/2,
 * north PI, west -PI/2 — the angle DECREASES as you turn right
 * (clockwise seen from above), opposite to a compass bearing.
 *
 * The HUD arrow glyph points up (ahead) and CSS rotate() is
 * clockwise-positive on screen, so a target on the viewer's right
 * needs +90deg. Facing north (view PI) with the target east
 * (bearing PI/2) that is view - bearing = +PI/2. The old code used
 * bearing - heading, which mirrored every arrow left/right: a
 * target on your right pointed left and vice versa. Ahead (0) and
 * behind (180) looked right, which is why it survived.
 *
 * Arrows are SCREEN-relative: viewHeading is where the camera is
 * actually looking (chase lag/swivel, Board/Eyes look-around all
 * included), so up = straight ahead on screen, right = right of
 * frame, down = behind the camera. In the default chase view that
 * is also rider-relative; swivel the camera and the arrow tracks
 * the view instead of silently changing meaning. */
export function wrapPi(a:number):number{
  while(a>Math.PI)a-=Math.PI*2;
  while(a<-Math.PI)a+=Math.PI*2;
  return a;
}
/** Bearing to a target offset, in the game's heading convention. */
export function bearingTo(dx:number,dz:number):number{
  return Math.atan2(dx,dz);
}
/** CSS rotation (deg) for an up-pointing arrow to a target at
 *  `bearing` seen from a camera looking along `viewHeading`. */
export function arrowRotationDeg(bearing:number,viewHeading:number):number{
  return wrapPi(viewHeading-bearing)*180/Math.PI;
}
