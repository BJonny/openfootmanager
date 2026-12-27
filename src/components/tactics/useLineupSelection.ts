import { useMemo, useState } from "react";

import type { PlayerData } from "../../store/gameStore";
import type { SquadSection } from "../squad/SquadTab.helpers";
import { useLineupDrag } from "./useLineupDrag";
import { swapVerdict } from "./swapBlockedReason";
import { getSelectedAndComparePlayers } from "./TacticsTab.helpers";

interface UseLineupSelectionArgs {
  lineupReady: boolean;
  playersById: Map<string, PlayerData>;
  startingXiIds: string[];
  /** Saves a new eleven; false when it was not saved, so the selection is kept. */
  persistStartingXI: (playerIds: string[]) => Promise<boolean>;
}

/**
 * The two-player selection and the Confirm swap rule, plus the handlers that change it. Split out
 * of `useTacticsLineup` so the selection state is not tangled with the lineup data and the writes
 * (#1426).
 */
export function useLineupSelection({
  lineupReady,
  playersById,
  startingXiIds,
  persistStartingXI,
}: UseLineupSelectionArgs) {
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [selectedPlayerSection, setSelectedPlayerSection] = useState<SquadSection | null>(null);
  const [comparePlayerId, setComparePlayerId] = useState<string | null>(null);
  const [comparePlayerSection, setComparePlayerSection] = useState<SquadSection | null>(null);

  const { comparePlayer, selectedPlayer } = getSelectedAndComparePlayers(
    comparePlayerId,
    playersById,
    selectedPlayerId,
  );

  // One rule for the Confirm swap button and for the line that says why it is off.
  const swap = useMemo(
    () =>
      swapVerdict({
        selected:
          selectedPlayer && selectedPlayerSection
            ? { player: selectedPlayer, section: selectedPlayerSection }
            : null,
        compare:
          comparePlayer && comparePlayerSection
            ? { player: comparePlayer, section: comparePlayerSection }
            : null,
        startingXiIds,
      }),
    [comparePlayer, comparePlayerSection, selectedPlayer, selectedPlayerSection, startingXiIds],
  );
  const canConfirmSwap = swap.nextXiIds !== null;
  const swapBlockedReason = swap.reason;

  function clearLineupSelection(): void {
    setSelectedPlayerId(null);
    setSelectedPlayerSection(null);
    setComparePlayerId(null);
    setComparePlayerSection(null);
  }

  async function handleLineupPlayerClick(playerId: string, section: SquadSection): Promise<void> {
    if (!selectedPlayerId || !selectedPlayerSection) {
      setSelectedPlayerId(playerId);
      setSelectedPlayerSection(section);
      return;
    }

    if (selectedPlayerId === playerId && selectedPlayerSection === section) {
      if (comparePlayerId && comparePlayerSection) {
        setSelectedPlayerId(comparePlayerId);
        setSelectedPlayerSection(comparePlayerSection);
        setComparePlayerId(null);
        setComparePlayerSection(null);
        return;
      }

      clearLineupSelection();
      return;
    }

    if (comparePlayerId === playerId && comparePlayerSection === section) {
      setComparePlayerId(null);
      setComparePlayerSection(null);
      return;
    }

    setComparePlayerId(playerId);
    setComparePlayerSection(section);
  }

  async function saveSwap(nextXiIds: string[] | null): Promise<void> {
    if (nextXiIds && (await persistStartingXI(nextXiIds))) clearLineupSelection();
  }

  const dragPlayer = useLineupDrag(lineupReady, playersById, startingXiIds, saveSwap);

  return {
    selectedPlayer,
    comparePlayer,
    selectedPlayerId,
    comparePlayerId,
    canConfirmSwap,
    swapBlockedReason,
    clearLineupSelection,
    handleLineupPlayerClick,
    handleConfirmSwap: () => saveSwap(swap.nextXiIds),
    dragPlayer,
  };
}
