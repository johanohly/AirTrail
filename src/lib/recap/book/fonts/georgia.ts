import bold from './gelasio-bold.woff2?inline';
import boldExtended from './gelasio-bold-ext.woff2?inline';
import italic from './gelasio-italic.woff2?inline';
import regular from './gelasio-regular.woff2?inline';

/*
 * Gelasio, which has Georgia's measurements and old-style figures. Only bold
 * sets names from the log. Regular is cut down to ASCII and italic to figures.
 */
export const FACES: { source: string; descriptors: FontFaceDescriptors }[] = [
  { source: regular, descriptors: { weight: '400' } },
  { source: italic, descriptors: { weight: '400', style: 'italic' } },
  { source: bold, descriptors: { weight: '700' } },
  {
    source: boldExtended,
    descriptors: { weight: '700', unicodeRange: 'U+0100-02FF, U+1E00-1EFF' },
  },
];
