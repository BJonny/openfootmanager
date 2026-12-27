import { describe, expect, it } from "vitest";
import type { EnginePlayerData, MatchEvent, MatchSnapshot } from "./types";
import { makeEnginePlayer, makeSnapshot } from "../../test-utils/matchSimulationScreen";
import { pitchFrames } from "./pitchFrames";

function fixture() {
  const snapshot = makeSnapshot({ current_minute: 12 }) as unknown as MatchSnapshot;
  for (const team of [snapshot.home_team, snapshot.away_team]) {
    team.players = Array.from(
      { length: 11 },
      (_, i) =>
        makeEnginePlayer({
          id: team.id + i,
          position: i === 0 ? "Goalkeeper" : i < 5 ? "Defender" : i < 9 ? "Midfielder" : "Forward",
        }) as unknown as EnginePlayerData,
    );
  }
  return snapshot;
}

const pass: MatchEvent = {
  minute: 12,
  side: "Home",
  zone: "Midfield",
  player_id: "home16",
  secondary_player_id: null,
  event_type: "PassCompleted",
};

describe("live pitch", () => {
  /** Given a kickoff, when the teams line up, then they face each other across the centre spot. */
  it("places the two elevens on opposite halves at kickoff", () => {
    const snapshot = fixture();
    snapshot.current_minute = 0;
    const [frame] = pitchFrames(snapshot);
    expect(frame.ball).toEqual({ x: 525, y: 340 });
    expect(frame.players).toHaveLength(22);
    for (const player of frame.players) {
      expect(player.x < 525).toBe(player.side === "Home");
    }
  });

  /** Given mirrored formations, when play advances, then opposing numbers stay legible. */
  it("separates overlapping attacking and defending lines", () => {
    const snapshot = fixture();
    snapshot.home_team.formation = snapshot.away_team.formation = "4-3-3";
    snapshot.ball_zone = "AwayDefense";
    const [frame] = pitchFrames(snapshot);
    for (const home of frame.players.filter((p) => p.side === "Home")) {
      for (const away of frame.players.filter((p) => p.side === "Away")) {
        expect(Math.hypot(home.x - away.x, home.y - away.y)).toBeGreaterThanOrEqual(46);
      }
    }
  });

  /** Given a pass, when possession advances, then the ball visits the passer and reaches the new zone. */
  it("follows the current minute and ignores old shots", () => {
    const snapshot = fixture();
    snapshot.events = [{ ...pass, minute: 11, event_type: "Goal" }, pass];
    snapshot.ball_zone = "AwayDefense";
    const frames = pitchFrames(snapshot);
    expect(frames).toHaveLength(2);
    const passer = frames[0].players.find((marker) => marker.player.id === pass.player_id);
    expect(passer?.y).toBe(frames[0].ball.y);
    expect(frames[1].ball.x).toBeGreaterThan(650);
    expect(frames[1].ball.x).toBeLessThan(885);
  });

  /** Given a goal, when it is animated, then the ball crosses the correct line before the restart. */
  it.each(["Home", "Away"] as const)("shows a %s goal in the opponent's net", (side) => {
    const snapshot = fixture();
    snapshot.events = [
      {
        ...pass,
        event_type: "Goal",
        side,
        player_id: side === "Home" ? "home19" : "away19",
        zone: side === "Home" ? "AwayBox" : "HomeBox",
      },
    ];
    const frames = pitchFrames(snapshot);
    expect(frames.some(({ ball }) => (side === "Home" ? ball.x > 1050 : ball.x < 0))).toBe(true);
    expect(frames[frames.length - 1].ball).toEqual({ x: 525, y: 340 });
  });

  /** Given a dismissal and substitution, when the shape changes, then only current players appear. */
  it("leaves a dismissed player's slot empty and uses the replacement", () => {
    const snapshot = fixture();
    snapshot.sent_off = ["home11"];
    snapshot.away_team.players[2].id = "replacement";
    snapshot.home_team.formation = "4-2-3-1";
    const [frame] = pitchFrames(snapshot);
    const ids = frame.players.map(({ player }) => player.id);
    expect(ids).toHaveLength(21);
    expect(ids).toContain("replacement");
    expect(ids).not.toContain("home11");
    expect(ids).not.toContain("away12");
  });
});
