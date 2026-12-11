





















import { ResilientImage } from '../../components/ResilientImage';





import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { SourceLabel } from '../SourceLabel';
import { usePresentation } from '../presentationModel';

export function GameSelectorModal() {
  const {
    currentView,
    selectedGame,
    setSelectedGame,
    showGameSelectorModal,
    setShowGameSelectorModal,
    navigateTo,
    GAMES,
  } = usePresentation();
  return (
        <AnimatePresence>
          {showGameSelectorModal && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setShowGameSelectorModal(false)}
                className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[200]"
              />
              <motion.div
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.9, opacity: 0 }}
                className="fixed inset-6 bg-[#1a0b2e] rounded-[32px] border border-white/10 z-[201] max-w-md mx-auto p-6 overflow-hidden flex flex-col"
              >
                <div className="flex justify-between items-center mb-6">
                  <h2 className="text-xl font-bold"><SourceLabel text={"All Communities"} /></h2>
                  <button onClick={() => setShowGameSelectorModal(false)} className="text-gray-500 hover:text-white font-bold"><SourceLabel text={"Close"} /></button>
                </div>
                <div className="flex-1 overflow-y-auto no-scrollbar space-y-4">
                  <button
                    onClick={() => {
                      setSelectedGame(null);
                      setShowGameSelectorModal(false);
                      if (currentView !== 'COMMUNITY') navigateTo('COMMUNITY');
                    }}
                    className={`w-full p-4 rounded-2xl border flex items-center justify-between transition-all ${
                      selectedGame === null ? 'bg-purple-600/20 border-purple-500/50' : 'bg-white/5 border-white/10'
                    }`}
                  >
                    <span className="font-bold"><SourceLabel text={"All Communities"} /></span>
                    {selectedGame === null && <CheckCircle2 className="w-5 h-5 text-purple-400" />}
                  </button>
                  {GAMES.map(game => (
                    <button
                      key={`selector-game-${game.id}`}
                      onClick={() => {
                        setSelectedGame(game);
                        setShowGameSelectorModal(false);
                        if (currentView === 'APPLY_PLAYER') {
                          navigateTo('APPLY_PLAYER_CATEGORY');
                        } else if (currentView !== 'COMMUNITY') {
                          navigateTo('COMMUNITY');
                        }
                      }}
                      className={`w-full p-4 rounded-2xl border flex items-center gap-4 transition-all ${
                        selectedGame?.id === game.id ? 'bg-purple-600/20 border-purple-500/50' : 'bg-white/5 border-white/10'
                      }`}
                    >
                      <ResilientImage src={game.imageUrl} className="w-12 h-12 rounded-xl object-cover" referrerPolicy="no-referrer" />
                      <span className="font-bold flex-1 text-start">{game.name}</span>
                      {selectedGame?.id === game.id && <CheckCircle2 className="w-5 h-5 text-purple-400" />}
                    </button>
                  ))}
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>
  );
}
