import { useBackLabel } from './backLabel';
import { playlinkNicknameLimit, type PlaylinkFields } from '@shared/personalProfile';
import { SourceLabel } from './SourceLabel';
import { ResilientImage } from '../components/ResilientImage';
import { useState } from 'react';
import { Gamepad2, ArrowLeft, Plus, Edit2, Send, Trash2 } from 'lucide-react';
import { Game, Playlink } from '@shared/types';

export const ManagePlaylinksView = ({
  playlinks,
  onAdd,
  onEdit,
  onDelete,
  onBack
}: {
  playlinks: Playlink[],
  onAdd: () => void,
  onEdit: (id: string) => void,
  onDelete: (id: string) => void,
  onBack: () => void
}) => {
  const backLabel = useBackLabel();
  return (
    <div className="flex flex-col min-h-screen bg-[#0a0514]">
      <div className="p-4 flex items-center justify-between border-b border-white/5 sticky top-0 bg-[#0a0514]/80 backdrop-blur-md z-30">
        <div className="flex items-center gap-4">
          <button aria-label={backLabel} onClick={onBack} className="inline-grid min-h-11 min-w-11 shrink-0 place-items-center p-2 hover:bg-white/5 rounded-full transition-colors">
            <ArrowLeft className="w-6 h-6 text-white rtl:rotate-180" />
          </button>
          <h2 className="text-xl font-bold text-white"><SourceLabel text={"Playlinks"} /></h2>
        </div>
        <button
          onClick={onAdd}
          className="min-h-11 min-w-11 grid place-items-center p-2 bg-purple-600 rounded-xl text-white active:scale-95 transition-all shadow-[0_0_15px_rgba(168,85,247,0.4)]"
        >
          <Plus aria-hidden="true" className="w-6 h-6" /><span className="sr-only"><SourceLabel text={"Add Playlink"} /></span>
        </button>
      </div>

      <div className="p-6 space-y-4">
        {playlinks.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center space-y-4">
            <div className="w-20 h-20 bg-white/5 rounded-3xl flex items-center justify-center border border-white/10">
              <Gamepad2 className="w-10 h-10 text-gray-700" />
            </div>
            <div className="space-y-1">
              <p className="text-white font-bold"><SourceLabel text={"No Playlinks Found"} /></p>
            </div>
            <button
              onClick={onAdd}
              className="px-8 py-3 bg-white/5 border border-white/10 rounded-2xl text-xs font-black uppercase tracking-widest text-purple-400 hover:bg-white/10 transition-all"
            >
              <SourceLabel text={"Add First Playlink"} />
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {playlinks.map(link => (
              <div key={link.id} className="relative group">
                <div className="p-5 bg-white/5 border border-white/10 rounded-3xl flex items-center gap-4 overflow-hidden">
                  <div className="w-16 h-16 rounded-2xl overflow-hidden shrink-0 border border-white/10">
                    <ResilientImage src={link.posterUrl} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-white font-bold text-sm truncate">{link.gameName}</p>
                    <p className="truncate text-purple-400 font-bold text-xs"><bdi>{link.nickname}</bdi></p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => onEdit(link.id)}
                      className="p-3 text-gray-600 hover:text-purple-400 hover:bg-purple-500/10 rounded-2xl transition-all active:scale-90"
                    >
                      <Edit2 aria-hidden="true" className="w-5 h-5" /><span className="sr-only"><SourceLabel text={"Edit Playlink"} /></span>
                    </button>
                    <button
                      onClick={() => onDelete(link.id)}
                      className="p-3 text-gray-600 hover:text-red-400 hover:bg-red-500/10 rounded-2xl transition-all active:scale-90"
                    >
                      <Trash2 aria-hidden="true" className="w-5 h-5" /><span className="sr-only"><SourceLabel text={"Delete Playlink"} /></span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const AddPlaylinkView = ({
  games,
  busy,
  onSave,
  onBack,
  initialData
}: {
  games: Game[],
  busy: boolean,
  onSave: (gameId: string, link: PlaylinkFields) => Promise<void>,
  onBack: () => void,
  initialData?: Playlink
}) => {
  const backLabel = useBackLabel();
  const [step, setStep] = useState<'GAME' | 'DETAILS'>(initialData ? 'DETAILS' : 'GAME');
  const [selectedGame, setSelectedGame] = useState<Game | null>(
    initialData ? (games.find(g => g.name === initialData.gameName) || null) : null
  );
  const [form, setForm] = useState({
    nickname: initialData?.nickname || '',
    platform: initialData?.platform || '',
    server: initialData?.server || '',
    rank: initialData?.rank || '',
    role: initialData?.role || '',
    style: initialData?.style || ''
  });

  const formOptions = {
    platforms: ['PC', 'Mobile', 'PS'],
    servers: ['North America', 'Europe', 'Asia', 'South America'],
    ranks: ['Iron', 'Bronze', 'Silver', 'Gold', 'Platinum', 'Emerald', 'Diamond', 'Master', 'Grandmaster', 'Challenger'],
    positions: ['Top', 'Jungle', 'Mid', 'ADC', 'Support', 'Entry', 'Duelist', 'Smokes'],
    styles: ['Aggressive', 'Passive', 'Team-player', 'Carry']
  };

  const handleGameSelect = (game: Game) => {
    setSelectedGame(game);
    setStep('DETAILS');
  };

  const canSave = Boolean(selectedGame && form.nickname.trim() && !busy);

  const handleSave = () => {
    if (!selectedGame || !canSave) return;
    const { nickname, platform, server, rank, role, style } = form;
    void onSave(selectedGame.id, {
      nickname,
      platform: platform ? platform as Playlink['platform'] : undefined,
      server: selectedGame.hasServer && server ? server : undefined,
      rank: selectedGame.hasRank && rank ? rank : undefined,
      role: selectedGame.hasMain && role ? role : undefined,
      style: style || undefined,
    });
  };

  return (
    <div className="flex flex-col min-h-screen bg-[#0a0514] pb-24">
      <div className="p-4 flex items-center justify-between border-b border-white/5 sticky top-0 bg-[#0a0514]/80 backdrop-blur-md z-30">
        <div className="flex items-center gap-4">
          <button aria-label={backLabel} disabled={busy} onClick={(step === 'DETAILS' && !initialData) ? () => setStep('GAME') : onBack} className="inline-grid min-h-11 min-w-11 shrink-0 place-items-center p-2 hover:bg-white/5 rounded-full transition-colors">
            <ArrowLeft className="w-6 h-6 text-white rtl:rotate-180" />
          </button>
          <h2 className="text-xl font-bold text-white"><SourceLabel text={step === 'GAME' ? 'Select Game' : 'Playlink Details'} /></h2>
        </div>
      </div>

      <div className="p-6">
        {step === 'GAME' ? (
          <div className="grid grid-cols-2 gap-4">
            {!games.length && <p className="col-span-2 py-6 text-center text-gray-400"><SourceLabel text={"All games already have a Playlink."} /></p>}
            {games.map(game => (
              <button
                key={game.id}
                onClick={() => handleGameSelect(game)}
                className="relative group aspect-[4/5] rounded-3xl overflow-hidden border-2 border-white/10 hover:border-purple-500/50 transition-all active:scale-95"
              >
                <ResilientImage src={game.imageUrl} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent flex flex-col justify-end p-4">
                  <p className="text-white font-black text-sm text-start leading-tight">{game.name}</p>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="space-y-6">
            <div className="space-y-4">
              <div className="space-y-2">
                <label htmlFor="playlink-nickname" className="text-xs font-semibold text-gray-400"><SourceLabel text={"Game Nickname/ID (Required)"} /></label>
                <input
                  type="text"
                  disabled={busy}
                  id="playlink-nickname"
                  dir="auto"
                  maxLength={playlinkNicknameLimit}
                  value={form.nickname}
                  onChange={(e) => setForm(prev => ({ ...prev, nickname: e.target.value }))}
                  className="w-full p-4 bg-white/5 border border-white/10 rounded-2xl text-white font-bold outline-none focus:border-purple-500/50 transition-all"
                />
              </div>

              {selectedGame?.hasRank && <div className="space-y-2">
                <label htmlFor="playlink-rank" className="text-xs font-semibold text-gray-400"><SourceLabel text={"Current Ranking"} /></label>
                <select
                    disabled={busy}
                  id="playlink-rank" value={form.rank}
                  onChange={(e) => setForm(prev => ({ ...prev, rank: e.target.value }))}
                  className="w-full p-4 bg-white/5 border border-white/10 rounded-2xl text-white font-bold appearance-none outline-none focus:border-purple-500/50"
                >
                  <option value=""><SourceLabel text={"Select Ranking"} /></option>
                  {formOptions.ranks.map(r => <option key={r} value={r}><SourceLabel text={r} /></option>)}
                </select>
              </div>}

              <div className="grid grid-cols-1 gap-4">
                {/* Platform */}
                <div className="space-y-2">
                  <label htmlFor="playlink-platform" className="text-xs font-semibold text-gray-400"><SourceLabel text={"Platform"} /></label>
                  <select
                    disabled={busy}
                    id="playlink-platform" value={form.platform}
                    onChange={(e) => setForm(prev => ({ ...prev, platform: e.target.value }))}
                    className="w-full p-4 bg-white/5 border border-white/10 rounded-2xl text-white font-bold appearance-none outline-none focus:border-purple-500/50"
                  >
                    <option value=""><SourceLabel text={"Select Platform"} /></option>
                    {formOptions.platforms.map(p => <option key={p} value={p}><SourceLabel text={p} /></option>)}
                  </select>
                </div>

                {/* Server */}
                {selectedGame?.hasServer && <div className="space-y-2">
                  <label htmlFor="playlink-server" className="text-xs font-semibold text-gray-400"><SourceLabel text={"Server"} /></label>
                  <select
                    disabled={busy}
                    id="playlink-server" value={form.server}
                    onChange={(e) => setForm(prev => ({ ...prev, server: e.target.value }))}
                    className="w-full p-4 bg-white/5 border border-white/10 rounded-2xl text-white font-bold appearance-none outline-none focus:border-purple-500/50"
                  >
                    <option value=""><SourceLabel text={"Select Server"} /></option>
                    {formOptions.servers.map(s => <option key={s} value={s}><SourceLabel text={s} /></option>)}
                  </select>
                </div>}

                <div className="grid grid-cols-2 gap-4">
                   {selectedGame?.hasMain && <div className="space-y-2">
                      <label htmlFor="playlink-role" className="text-xs font-semibold text-gray-400"><SourceLabel text={"Position/Role"} /></label>
                      <select
                    disabled={busy}
                        id="playlink-role" value={form.role}
                        onChange={(e) => setForm(prev => ({ ...prev, role: e.target.value }))}
                        className="w-full p-4 bg-white/5 border border-white/10 rounded-2xl text-white font-bold appearance-none outline-none focus:border-purple-500/50"
                      >
                        <option value=""><SourceLabel text={"Select Role"} /></option>
                        {formOptions.positions.map(p => <option key={p} value={p}><SourceLabel text={p} /></option>)}
                      </select>
                   </div>}
                   <div className="space-y-2">
                      <label htmlFor="playlink-style" className="text-xs font-semibold text-gray-400"><SourceLabel text={"Play Style"} /></label>
                      <select
                    disabled={busy}
                        id="playlink-style" value={form.style}
                        onChange={(e) => setForm(prev => ({ ...prev, style: e.target.value }))}
                        className="w-full p-4 bg-white/5 border border-white/10 rounded-2xl text-white font-bold appearance-none outline-none focus:border-purple-500/50"
                      >
                        <option value=""><SourceLabel text={"Select Style"} /></option>
                        {formOptions.styles.map(p => <option key={p} value={p}><SourceLabel text={p} /></option>)}
                      </select>
                   </div>
                </div>
              </div>

            </div>
          </div>
        )}
      </div>

      <div className="fixed bottom-0 left-0 right-0 p-6 bg-gradient-to-t from-[#0a0514] via-[#0a0514] to-transparent z-40">
          <button
          disabled={!canSave}
          onClick={handleSave}
          className={`w-full py-4 rounded-2xl font-black uppercase tracking-widest text-sm transition-all shadow-[0_0_20px_rgba(168,85,247,0.3)] flex items-center justify-center gap-2 ${
            !canSave
              ? 'bg-white/5 text-gray-600 border border-white/5 cursor-not-allowed shadow-none'
              : 'bg-purple-600 text-white hover:brightness-110'
          }`}
        >
          <Send className="w-4 h-4" /><SourceLabel text={busy ? 'Saving…' : 'Save'} /></button>
      </div>

    </div>
  );
};
