import type * as maplibregl from 'maplibre-gl';
import type { CustomImageSpec } from 'svelte-maplibre';

export const supportsMapWebGL = () => {
  const canvas = document.createElement('canvas');

  const gl =
    canvas.getContext('webgl2') ||
    canvas.getContext('webgl') ||
    (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
  // Otherwise it counts towards the browser's context limit until collected.
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return !!gl;
};

export const applyStyleLayerVisibility = (
  map: maplibregl.Map,
  layerIds: readonly string[],
  visibility: 'visible' | 'none',
) => {
  for (const layerId of layerIds) {
    if (!map.getLayer(layerId)) {
      continue;
    }

    if (map.getLayoutProperty(layerId, 'visibility') === visibility) {
      continue;
    }

    map.setLayoutProperty(layerId, 'visibility', visibility);
  }
};

export const bindStyleLayerVisibility = (
  map: maplibregl.Map,
  layerIds: readonly string[],
  visibility: 'visible' | 'none',
) => {
  const syncVisibility = () => {
    applyStyleLayerVisibility(map, layerIds, visibility);
  };

  syncVisibility();
  map.on('styledata', syncVisibility);

  return () => {
    map.off('styledata', syncVisibility);
  };
};

/*
 * After a style change svelte-maplibre adds the app's layers back on top of
 * everything. Areas belong under the labels, where they are added at first.
 */
export const bindLayersBelowLabels = (
  map: maplibregl.Map,
  isArea: (layerId: string) => boolean,
) => {
  const sync = () => {
    const { layers } = map.getStyle();
    const firstLabel = layers.findIndex(({ type }) => type === 'symbol');
    if (firstLabel < 0) return;
    for (const { id } of layers.slice(firstLabel))
      if (isArea(id)) map.moveLayer(id, layers[firstLabel]!.id);
  };

  map.on('style.load', sync);

  return () => {
    map.off('style.load', sync);
  };
};

export const bindRuntimeMapImages = (
  map: maplibregl.Map,
  images: CustomImageSpec[],
) => {
  let cancelled = false;
  const pendingImageIds = new Set<string>();

  const syncImages = (force = false) => {
    if (!map.loaded() && !force) {
      return;
    }

    for (const image of images) {
      if ('url' in image) {
        if (map.hasImage(image.id)) {
          continue;
        }

        if (pendingImageIds.has(image.id)) {
          continue;
        }

        pendingImageIds.add(image.id);

        map
          .loadImage(image.url)
          .then((imageData) => {
            if (cancelled) {
              return;
            }

            if (map.hasImage(image.id)) {
              return;
            }

            map.addImage(image.id, imageData.data, image.options);
          })
          .catch((error) => {
            if (!cancelled) {
              console.error(error);
            }
          })
          .finally(() => {
            pendingImageIds.delete(image.id);
          });

        continue;
      }

      if (map.hasImage(image.id)) {
        continue;
      }

      map.addImage(image.id, image.data, image.options);
    }
  };

  syncImages();

  const handleStyleLoad = () => {
    syncImages(true);
  };

  map.on('style.load', handleStyleLoad);

  return () => {
    cancelled = true;
    map.off('style.load', handleStyleLoad);
  };
};
