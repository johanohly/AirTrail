/*
 * Android and most Linux systems have no Georgia, and the serif they use
 * instead changes the lettering and is sometimes too wide. They get a stand-in
 * under the same name. An image can't reach the page's fonts, so it also comes
 * as a style sheet to put inside the drawing.
 */
let sheet: Promise<string> | undefined;

const hasGeorgia = () => {
  const c = document.createElement('canvas').getContext('2d')!;
  const width = (family: string) => {
    c.font = `100px ${family}`;
    return c.measureText('Passport 2025').width;
  };
  return width('Georgia, serif') !== width('serif');
};

const load = async () => {
  if (hasGeorgia()) return '';
  const { FACES } = await import('./fonts/georgia');
  for (const { source, descriptors } of FACES)
    document.fonts.add(new FontFace('Georgia', `url(${source})`, descriptors));
  return FACES.map(
    ({ source, descriptors: d }) =>
      `@font-face{font-family:Georgia;src:url(${source});font-weight:${d.weight};font-style:${d.style ?? 'normal'};${d.unicodeRange ? `unicode-range:${d.unicodeRange}` : ''}}`,
  ).join('');
};

export const loadSerif = () =>
  (sheet ??= load().catch(() => {
    // The system's own serif is still readable, and offline it is all there is.
    sheet = undefined;
    return '';
  }));
