import { FontAwesomeIcon, faXmark, faLinkedin as faLinkedinBrand, faGithub as faGithubBrand } from '../utils/Icons';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

// Dados dos alunos (substitua pelos dados reais)
const alunos = [
  {
    nome: "João Silva",
    linkedin: "https://linkedin.com/in/joaosilva",
    github: "https://github.com/joaosilva",
    contribuicoes: "Mapa base, integração Leaflet, estrutura do projeto",
    foto: "https://ui-avatars.com/api/?name=João+Silva&background=0D9488&color=fff"
  },
  {
    nome: "Maria Santos",
    linkedin: "https://linkedin.com/in/mariasantos",
    github: "https://github.com/mariasantos",
    contribuicoes: "Camadas vetoriais, sidebar, controles de visibilidade",
    foto: "https://ui-avatars.com/api/?name=Maria+Santos&background=0D9488&color=fff"
  },
  {
    nome: "Pedro Costa",
    linkedin: "https://linkedin.com/in/pedrocosta",
    github: "https://github.com/pedrocosta",
    contribuicoes: "Design UI/UX, responsividade, animações",
    foto: "https://ui-avatars.com/api/?name=Pedro+Costa&background=0D9488&color=fff"
  },
  {
    nome: "Ana Oliveira",
    linkedin: "https://linkedin.com/in/anaoliveira",
    github: "https://github.com/anaoliveira",
    contribuicoes: "Documentação, deploy, créditos",
    foto: "https://ui-avatars.com/api/?name=Ana+Oliveira&background=0D9488&color=fff"
  }
];

const Sidebar = ({ isOpen, onClose }: SidebarProps) => {
  return (
    <>
      {/* Overlay escuro (fecha ao clicar fora) */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/20 z-20 transition-opacity duration-300 backdrop-blur-sm"
          onClick={onClose}
        />
      )}

      {/* Sidebar - Equipe */}
      <div
        className={`fixed top-0 right-0 h-full bg-white/95 backdrop-blur-xl shadow-2xl z-30 transition-all duration-500 ease-in-out overflow-y-auto w-80 ${isOpen ? 'translate-x-0' : 'translate-x-full'
          }`}
        style={{ boxShadow: '-10px 0px 40px rgba(0,0,0,0.15)' }}
      >
        {/* Header da Sidebar com botão de fechar */}
        <div className="sticky top-0 bg-white/95 backdrop-blur-xl border-b border-gray-100 p-4 flex justify-between items-center">
          <h2 className="text-lg font-semibold text-gray-900">Equipe</h2>
          <button
            onClick={onClose}
            className="text-gray-500 hover:text-gray-700 p-2 hover:bg-gray-100 rounded-lg transition-colors"
          >
            <FontAwesomeIcon icon={faXmark} className="text-lg" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          {alunos.map((aluno, index) => (
            <div key={index} className="p-3 rounded-lg bg-white border border-gray-100 hover:border-gray-200 transition">
              <div className="flex gap-2 mb-2">
                <img
                  src={aluno.foto}
                  alt={aluno.nome}
                  className="w-10 h-10 rounded-full object-cover"
                />
                <div className="flex-1">
                  <p className="font-semibold text-sm text-gray-800">{aluno.nome}</p>
                  <p className="text-xs text-gray-500 leading-tight mt-0.5">{aluno.contribuicoes}</p>
                </div>
              </div>
              <div className="flex gap-2 mt-2">
                <a
                  href={aluno.linkedin}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 text-center py-1.5 text-xs bg-blue-50 text-blue-600 hover:bg-blue-100 rounded transition font-medium"
                >
                  <FontAwesomeIcon icon={faLinkedinBrand} /> LinkedIn
                </a>
                <a
                  href={aluno.github}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 text-center py-1.5 text-xs bg-gray-100 text-gray-700 hover:bg-gray-200 rounded transition font-medium"
                >
                  <FontAwesomeIcon icon={faGithubBrand} /> GitHub
                </a>
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="sticky bottom-0 bg-white/95 backdrop-blur-xl border-t border-gray-100 p-4 text-xs text-gray-500 text-center">
          <p>© {new Date().getFullYear()} UFPR</p>
          <p className="mt-1">Cadastro Técnico e Multifinalitário</p>
        </div>
      </div>
    </>
  );
};

export default Sidebar;