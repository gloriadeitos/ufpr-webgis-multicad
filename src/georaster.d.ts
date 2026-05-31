declare module 'georaster' {
    const parseGeoraster: (input: ArrayBuffer | string) => Promise<any>;
    export default parseGeoraster;
}

declare module 'georaster-layer-for-leaflet' {
    import type * as L from 'leaflet';
    interface GeoRasterLayerOptions {
        georaster: any;
        opacity?: number;
        resolution?: number;
        [key: string]: any;
    }
    class GeoRasterLayer extends (L.GridLayer as any) {
        constructor(options: GeoRasterLayerOptions);
    }
    export default GeoRasterLayer;
}
