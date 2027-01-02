/*
 * Android and most Linux systems have no Georgia, and the serif they use
 * instead changes the lettering and is sometimes too wide. They get a stand-in
 * under the same name. An image can't reach the page's fonts, so it also comes
 * as a style sheet to put inside the drawing.
 */
let sheet: Promise<string> | undefined;

const hasGeorgia = () => {
  const context = document.createElement('canvas').getContext('2d')!;
  const width = (family: string) => {
    context.font = `100px ${family}`;
    return context.measureText('Passport 2025').width;
  };
  return width('Georgia, serif') !== width('serif');
};

const load = async () => {
  if (hasGeorgia()) return '';
  const { FACES } =
    await import('#lib/components/recap/passport/page-images/fonts/georgia.ts');
  for (const { source, descriptors } of FACES)
    document.fonts.add(new FontFace('Georgia', `url(${source})`, descriptors));
  return FACES.map(({ source, descriptors }) => {
    const range = descriptors.unicodeRange
      ? `unicode-range:${descriptors.unicodeRange}`
      : '';
    return `@font-face{font-family:Georgia;src:url(${source});font-weight:${descriptors.weight};font-style:${descriptors.style ?? 'normal'};${range}}`;
  }).join('');
};

export const loadSerif = () => {
  sheet ??= load().catch(() => {
    // The system serif is still readable offline.
    sheet = undefined;
    return '';
  });
  return sheet;
};
