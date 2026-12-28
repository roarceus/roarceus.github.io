import { CanvasTexture, SRGBColorSpace } from 'three';

/** What the booth (#344) and the plunger (#367) paint: pictures, and the speech bubbles over them. */

/** A picture that `draw` paints. */
export function painted(
  width: number,
  height: number,
  draw: (pen: CanvasRenderingContext2D) => void,
): CanvasTexture {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [width, height];
  const pen = canvas.getContext('2d');
  if (pen) {
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    draw(pen);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** A speech bubble over something that floats or stands in the harbor, with its tail at the middle: `width` by 150. */
export const speech = (
  text: string,
  width: number,
  paint: Record<'booth-paper' | 'booth-ink', string>,
): CanvasTexture =>
  painted(width, 150, (pen) => {
    const middle = width / 2;
    pen.fillStyle = paint['booth-paper'];
    pen.beginPath();
    pen.roundRect(4, 4, width - 8, 104, 34);
    pen.moveTo(middle - 30, 104);
    pen.lineTo(middle, 146);
    pen.lineTo(middle + 30, 104);
    pen.fill();
    pen.fillStyle = paint['booth-ink'];
    pen.font = 'bold 56px Inter, system-ui, sans-serif';
    pen.fillText(text, middle, 59);
  });
