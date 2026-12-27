import { type DragEvent, useState } from "react";
import { isMatchDayEligible } from "../../lib/playerSquad";
import type { PlayerData } from "../../store/gameStore";
import { type SwapSide, swapVerdict } from "./swapBlockedReason";

export function useLineupDrag(
  ready: boolean,
  playersById: Map<string, PlayerData>,
  startingXiIds: string[],
  saveSwap: (ids: string[]) => Promise<void>,
) {
  const [sourceId, setSourceId] = useState<string | null>(null);
  const [targetId, setTargetId] = useState<string | null>(null);

  function reset() {
    setSourceId(null);
    setTargetId(null);
  }

  function side(player: PlayerData): SwapSide {
    return { player, section: startingXiIds.includes(player.id) ? "xi" : "bench" };
  }

  return (player: PlayerData) => {
    const target = side(player);
    if (!ready || (target.section === "bench" && !isMatchDayEligible(player))) return {};

    // Only a drag started in this lineup can change it. Never trust an external drop payload.
    const source = sourceId && playersById.get(sourceId);
    const next =
      source &&
      swapVerdict({
        selected: side(source),
        compare: target,
        startingXiIds,
      }).nextXiIds;

    return {
      draggable: true,
      "data-drop-target": targetId === player.id || undefined,
      onDragStart(event: DragEvent) {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", player.match_name);
        setSourceId(player.id);
      },
      onDragOver(event: DragEvent) {
        if (!next) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        setTargetId(player.id);
      },
      onDragLeave(event: DragEvent) {
        if (
          event.relatedTarget instanceof Node &&
          event.currentTarget.contains(event.relatedTarget)
        )
          return;
        if (targetId === player.id) setTargetId(null);
      },
      onDrop(event: DragEvent) {
        if (!next) return;
        event.preventDefault();
        reset();
        void saveSwap(next);
      },
      onDragEnd: reset,
    };
  };
}
