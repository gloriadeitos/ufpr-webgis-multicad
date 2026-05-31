import { useState } from 'react';
import Header from '../components/Header';
import Footer from '../components/Footer';
import Sidebar from '../components/Sidebar';
import Map from '../components/Map';

const Home = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false); // Começa fechada
  const [mapGalleryOpen, setMapGalleryOpen] = useState(false);
  const [baseLayer, setBaseLayer] = useState('osm');
  const [vectorVisibility, setVectorVisibility] = useState({
    parcelas: true,
    edificacoes: false,
    vegetacao: false,
    hidrografia: false,
  });

  const handleBaseLayerChange = (layer: string) => {
    setBaseLayer(layer);
  };

  const handleVectorLayerChange = (layer: string, visible: boolean) => {
    setVectorVisibility(prev => ({ ...prev, [layer]: visible }));
  };

  const toggleSidebar = () => {
    setSidebarOpen(!sidebarOpen);
  };

  const toggleMapGallery = () => {
    setMapGalleryOpen(!mapGalleryOpen);
  };

  return (
    <div className="flex flex-col h-screen">
      <Header
        baseLayer={baseLayer}
        onBaseLayerChange={handleBaseLayerChange}
        vectorVisibility={vectorVisibility}
        onVectorLayerChange={handleVectorLayerChange}
        onToggleSidebar={toggleSidebar}
        mapGalleryOpen={mapGalleryOpen}
        onMapGalleryToggle={toggleMapGallery}
      />

      <div className="flex flex-1 relative overflow-hidden">
        <Sidebar
          isOpen={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
        />

        <main className="flex-1 w-full">
          <div className="h-full w-full">
            <Map
              baseLayer={baseLayer}
              vectorVisibility={vectorVisibility}
            />
          </div>
        </main>
      </div>

      <Footer />
    </div>
  );
};

export default Home;