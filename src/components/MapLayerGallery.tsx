import { useState, useRef, useEffect } from 'react';
import { FontAwesomeIcon, faMap, faChevronLeft, faChevronRight } from '../utils/Icons';

interface MapLayerGalleryProps {
    baseLayer: string;
    onBaseLayerChange: (layer: string) => void;
    isOpen: boolean;
    onToggle: () => void;
}

const MapLayerGallery = ({ baseLayer, onBaseLayerChange, isOpen, onToggle }: MapLayerGalleryProps) => {
    const scrollContainerRef = useRef<HTMLDivElement>(null);
    const [scrollPosition, setScrollPosition] = useState(0);
    const [maxScroll, setMaxScroll] = useState(0);

    // Atualizar posição de scroll e calcular maxScroll
    useEffect(() => {
        const container = scrollContainerRef.current;
        if (!container) return;

        const updateMaxScroll = () => {
            setMaxScroll(Math.max(0, container.scrollWidth - container.clientWidth));
        };

        updateMaxScroll();

        const handleScroll = () => {
            setScrollPosition(container.scrollLeft);
        };

        container.addEventListener('scroll', handleScroll);
        window.addEventListener('resize', updateMaxScroll);

        return () => {
            container.removeEventListener('scroll', handleScroll);
            window.removeEventListener('resize', updateMaxScroll);
        };
    }, [isOpen]);

    const maps = [
        {
            id: 'osm',
            name: 'OpenStreetMap',
            thumbnail: 'https://tile.openstreetmap.org/2/2/1.png',
            description: 'Detalhado'
        },
        {
            id: 'satellite',
            name: 'Satélite (Esri)',
            thumbnail: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/2/2/1',
            description: 'Imagem aérea'
        },
        {
            id: 'topo',
            name: 'Topográfico',
            thumbnail: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/2/2/1',
            description: 'Com relevo'
        },
        {
            id: 'streets',
            name: 'Ruas (Esri)',
            thumbnail: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/2/2/1',
            description: 'Ruas e limites'
        },
        {
            id: 'dark',
            name: 'Dark Map',
            thumbnail: 'https://basemaps.cartocdn.com/dark_all/2/2/1.png',
            description: 'Tema escuro'
        },
        {
            id: 'light',
            name: 'Light Map',
            thumbnail: 'https://basemaps.cartocdn.com/light_all/2/2/1.png',
            description: 'Tema claro'
        }
    ];

    const handleSelect = (layerId: string) => {
        onBaseLayerChange(layerId);
    };

    const scroll = (direction: 'left' | 'right') => {
        if (scrollContainerRef.current) {
            const scrollAmount = 300;
            scrollContainerRef.current.scrollBy({
                left: direction === 'left' ? -scrollAmount : scrollAmount,
                behavior: 'smooth',
            });
        }
    };

    return (
        <>
            {/* Botão no Header */}
            <button
                onClick={onToggle}
                className={`flex items-center justify-center w-10 h-10 rounded-lg transition-all duration-200 ${isOpen
                    ? 'bg-blue-100 text-blue-700 border border-blue-300'
                    : 'bg-gray-100/80 hover:bg-gray-200/80 text-gray-700 border border-gray-200/50'
                    }`}
                title="Galeria de Mapas"
            >
                <FontAwesomeIcon icon={faMap} className="text-lg" />
            </button>

            {/* Carrossel com fundo blur igual à sidebar */}
            {isOpen && (
                <div className="absolute top-full left-0 right-0 border-b border-gray-200/50 bg-white/95 backdrop-blur-xl z-10 shadow-xl">
                    <div className="px-4 sm:px-6 py-3 space-y-2">
                        {/* Botões e Container */}
                        <div className="flex items-center gap-3">
                            {/* Botão Esquerda - estilo arredondado */}
                            <button
                                onClick={() => scroll('left')}
                                className="shrink-0 flex items-center justify-center w-8 h-8 rounded-full bg-white/80 hover:bg-gray-100 transition-all duration-200 shadow-sm border border-gray-200/50"
                                title="Scroll esquerda"
                            >
                                <FontAwesomeIcon icon={faChevronLeft} className="text-gray-700 text-sm" />
                            </button>

                            {/* Container de Scroll com centralização */}
                            <div
                                ref={scrollContainerRef}
                                className="flex-1 overflow-x-auto scroll-smooth"
                                style={{ scrollBehavior: 'smooth' }}
                            >
                                <div className="flex justify-center">
                                    <div className="flex gap-3 pb-1">
                                        {maps.map((map) => (
                                            <button
                                                key={map.id}
                                                onClick={() => handleSelect(map.id)}
                                                className={`shrink-0 group relative rounded-lg overflow-hidden border-2 transition-all duration-200 w-36 h-28 ${baseLayer === map.id
                                                    ? 'border-blue-500 ring-2 ring-blue-300'
                                                    : 'border-gray-200 hover:border-gray-300'
                                                    }`}
                                            >
                                                {/* Thumbnail */}
                                                <img
                                                    src={map.thumbnail}
                                                    alt={map.name}
                                                    className="w-full h-full object-cover group-hover:opacity-75 transition-opacity"
                                                    onError={(e) => {
                                                        (e.target as HTMLImageElement).src = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22%3E%3Crect fill=%22%23e5e7eb%22 width=%22100%22 height=%22100%22/%3E%3C/svg%3E';
                                                    }}
                                                />

                                                {/* Overlay */}
                                                <div className={`absolute inset-0 flex flex-col items-center justify-center transition-colors ${baseLayer === map.id
                                                    ? 'bg-blue-500/20'
                                                    : 'bg-black/0 group-hover:bg-black/20'
                                                    }`}>
                                                    {baseLayer === map.id && (
                                                        <div className="text-white text-2xl drop-shadow-lg">✓</div>
                                                    )}
                                                </div>

                                                {/* Labels */}
                                                <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent p-1.5">
                                                    <p className="text-white text-xs font-semibold truncate">{map.name}</p>
                                                    <p className="text-gray-200 text-[10px]">{map.description}</p>
                                                </div>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            {/* Botão Direita - estilo arredondado */}
                            <button
                                onClick={() => scroll('right')}
                                className="shrink-0 flex items-center justify-center w-8 h-8 rounded-full bg-white/80 hover:bg-gray-100 transition-all duration-200 shadow-sm border border-gray-200/50"
                                title="Scroll direita"
                            >
                                <FontAwesomeIcon icon={faChevronRight} className="text-gray-700 text-sm" />
                            </button>
                        </div>

                        {/* Indicador de Posição - Estilo Apple (bolinhas cinza escuro) */}
                        <div className="flex items-center justify-center gap-1.5">
                            {maps.map((_, index) => {
                                const dotPosition = index * (maxScroll / (maps.length - 1));
                                const isActive = Math.abs(scrollPosition - dotPosition) < 50;

                                return (
                                    <button
                                        key={index}
                                        onClick={() => {
                                            if (scrollContainerRef.current) {
                                                const container = scrollContainerRef.current;
                                                const targetScroll = index * (container.scrollWidth - container.clientWidth) / (maps.length - 1);
                                                container.scrollTo({
                                                    left: targetScroll,
                                                    behavior: 'smooth'
                                                });
                                            }
                                        }}
                                        className={`rounded-full transition-all duration-300 ${isActive
                                                ? 'w-2 h-2 bg-gray-700'
                                                : 'w-1.5 h-1.5 bg-gray-400 hover:bg-gray-500'
                                            }`}
                                    />
                                );
                            })}
                        </div>
                    </div>
                </div>
            )}
        </>
    );
};

export default MapLayerGallery;