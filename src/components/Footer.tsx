import { useState } from 'react';
import { FontAwesomeIcon, faEye, faEyeSlash, faDownload } from '../utils/Icons';
import type { LayerConfig } from './Map';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';

export interface LayerDockItem extends LayerConfig {
  icon: IconDefinition;
}

interface FooterProps {
  layers: LayerDockItem[];
  layerVisibility: Record<string, boolean>;
  onToggleLayer: (id: string) => void;
  onDownloadLayer: (id: string) => void;
}

const Footer = ({ layers, layerVisibility, onToggleLayer, onDownloadLayer }: FooterProps) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [barHovered, setBarHovered] = useState(false);
  const hoveredLayer = layers.find(l => l.id === hoveredId);

  return (
    <footer className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 pointer-events-none">
      <div
        className="pointer-events-auto bg-white/20 backdrop-blur-2xl border border-white/40 rounded-3xl shadow-2xl px-5 pt-3 pb-2 flex flex-col items-center gap-0"
        onMouseEnter={() => setBarHovered(true)}
        onMouseLeave={() => { setBarHovered(false); setHoveredId(null); }}
      >

        {/* Círculos */}
        <div className="flex items-end gap-6">
          {layers.map(layer => {
            const visible = layerVisibility[layer.id] ?? true;
            return (
              <div
                key={layer.id}
                className="flex flex-col items-center group"
                onMouseEnter={() => setHoveredId(layer.id)}
                onMouseLeave={() => setHoveredId(null)}
              >
                {/* Botões de controle — animam altura no hover */}
                <div className="flex gap-1 max-h-0 overflow-hidden group-hover:max-h-8 group-hover:mb-1.5 transition-all duration-300 ease-out pointer-events-none group-hover:pointer-events-auto">
                  <button
                    onClick={() => onToggleLayer(layer.id)}
                    className="w-6 h-6 rounded-full bg-white/90 backdrop-blur-sm border border-white/60 shadow-md flex items-center justify-center text-gray-700 hover:bg-white hover:scale-110 transition-all duration-150"
                    title={visible ? 'Ocultar' : 'Mostrar'}
                  >
                    <FontAwesomeIcon icon={visible ? faEye : faEyeSlash} className="text-[9px]" />
                  </button>
                  <button
                    onClick={() => onDownloadLayer(layer.id)}
                    className="w-6 h-6 rounded-full bg-white/90 backdrop-blur-sm border border-white/60 shadow-md flex items-center justify-center text-gray-700 hover:bg-white hover:scale-110 transition-all duration-150"
                    title="Baixar"
                  >
                    <FontAwesomeIcon icon={faDownload} className="text-[9px]" />
                  </button>
                </div>

                {/* Círculo */}
                <div
                  className={`rounded-full flex items-center justify-center shadow-md transition-all duration-300 ease-out group-hover:scale-110 group-hover:-translate-y-0.5 ${visible ? 'w-11 h-11' : 'w-7 h-7 opacity-40'
                    }`}
                  style={{
                    backgroundColor: visible ? layer.color : '#9ca3af',
                    boxShadow: visible ? `0 3px 12px ${layer.color}77` : 'none',
                  }}
                >
                  <FontAwesomeIcon
                    icon={layer.icon}
                    className="text-white drop-shadow"
                    style={{ fontSize: visible ? '1rem' : '0.75rem' }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Área do label — aparece/some com a barra, texto troca sem animação */}
        <div className={`overflow-hidden transition-all duration-200 ease-out flex items-center justify-center ${barHovered ? 'max-h-5 opacity-100 mt-2' : 'max-h-0 opacity-0 mt-0'
          }`}>
          <p className="text-[11px] font-medium text-gray-700 text-center whitespace-nowrap">
            {hoveredLayer?.label ?? '\u00A0'}
          </p>
        </div>

      </div>
    </footer>
  );
};

export default Footer;