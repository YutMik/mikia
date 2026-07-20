import { useGameStore } from "../game/store";

/** イベントカード: 組立説明書の「注意ページ」風モーダル */
export default function EventCard() {
  const { pendingCards, teaser, dismissCards } = useGameStore();
  if (pendingCards.length === 0 && !teaser) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-paper border-4 border-ink rounded-sm max-w-md w-full p-6 shadow-xl">
        {pendingCards.map((e) => (
          <div key={`${e.week}-${e.type}-${e.target}`} className="mb-4">
            <div className="flex items-start gap-3">
              <span className="text-4xl" aria-hidden>
                ⚠
              </span>
              <div>
                <h2 className="font-display font-black text-lg text-warn">{e.card.title}</h2>
                <p className="mt-1 text-sm leading-relaxed">{e.card.body}</p>
                {e.card.hint && (
                  <p className="mt-2 text-xs text-ink/60 border-l-2 border-blueprint pl-2">
                    💡 {e.card.hint}
                  </p>
                )}
              </div>
            </div>
          </div>
        ))}
        {pendingCards.length === 0 && teaser && (
          <div className="flex items-start gap-3">
            <span className="text-4xl" aria-hidden>
              👀
            </span>
            <p className="text-sm italic leading-relaxed pt-1">{teaser}</p>
          </div>
        )}
        <button
          type="button"
          onClick={dismissCards}
          className="mt-2 w-full py-2 font-display font-bold bg-ink text-paper rounded-sm hover:bg-ink/80"
        >
          わかった
        </button>
      </div>
    </div>
  );
}
