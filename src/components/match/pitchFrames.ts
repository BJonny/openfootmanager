import { layoutFormationSlots } from "./FormationPitch";
import type { EnginePlayerData, MatchEvent, MatchSnapshot } from "./types";

type Side = MatchEvent["side"];
export interface Point {
  x: number;
  y: number;
}

interface Marker extends Point {
  player: EnginePlayerData;
  side: Side;
}

interface Frame {
  players: Marker[];
  ball: Point;
  event?: MatchEvent;
}

// The engine reports zones, not tracking data. Draw illustrative movement in decimetres.
const zones: Record<string, number> = {
  HomeBox: 110,
  HomeDefense: 270,
  Midfield: 525,
  AwayDefense: 780,
  AwayBox: 940,
};

function lineup(snapshot: MatchSnapshot, side: Side): Marker[] {
  const team = side === "Home" ? snapshot.home_team : snapshot.away_team;
  return layoutFormationSlots(team.formation, team.players, snapshot.sent_off).map(
    ({ player, x, y }) => {
      const depth = 55 + (88 - y) * 6;
      const lane = 340 + (x - 50) * 8;
      return {
        player,
        side,
        x: side === "Home" ? depth : 1050 - depth,
        y: side === "Home" ? lane : 680 - lane,
      };
    },
  );
}

function shape(line: Marker[], ball: Point, side: Side, actor?: string | null): Marker[] {
  return line.map((slot) => {
    const direction = slot.side === "Home" ? 1 : -1;
    const keeper = slot.player.position === "Goalkeeper";
    const depth = direction === 1 ? slot.x : 1050 - slot.x;
    const pressure = direction * (ball.x - 525);
    const push = pressure > 0 ? 0.9 : 0.09 + depth / 1500;
    const shift = keeper ? pressure * 0.05 : pressure * push;
    const x = slot.x + direction * shift;
    const y = slot.y + (ball.y - 340) * (keeper ? 0.1 : 0.19);
    if (slot.player.id === actor) return { ...slot, x: ball.x - 30 * direction, y: ball.y };
    const nearby = !keeper && Math.hypot(x - ball.x, y - ball.y) < 60;
    const support = slot.side === side ? -1 : 1;
    const adjusted = nearby ? ball.x + support * 68 * direction : x;
    return { ...slot, x: Math.max(30, Math.min(1020, adjusted)), y };
  });
}

function actionBall(event: MatchEvent, line: Marker[]): Point {
  const home = event.side === "Home";
  const actor = line.find(({ player }) => player.id === event.player_id);
  const lane = actor?.y ?? 340;
  if (event.event_type === "Corner") return { x: home ? 1040 : 10, y: lane < 340 ? 10 : 670 };
  if (event.event_type === "GoalKick") return { x: home ? 65 : 985, y: 340 };
  if (event.event_type.startsWith("Penalty")) return { x: home ? 940 : 110, y: 340 };
  const x = zones[event.zone] ?? 525;
  return { x, y: x === 110 || x === 940 ? 340 + (lane - 340) * 0.45 : lane };
}

function shotEnd(event: MatchEvent): Point | undefined {
  const home = event.side === "Home";
  const sign = event.minute % 2 ? 1 : -1;
  switch (event.event_type) {
    case "Goal":
    case "PenaltyGoal":
      return { x: home ? 1064 : -14, y: 340 + sign * 22 };
    case "ShotSaved":
      return { x: home ? 1018 : 32, y: 340 + sign * 24 };
    case "PenaltyMiss":
    case "ShotOffTarget":
      return { x: home ? 1050 : 0, y: 340 + sign * 85 };
    case "ShotBlocked":
      return { x: home ? 970 : 80, y: 340 + sign * 42 };
  }
}

function finishShot(frame: Frame, event: MatchEvent, ball: Point): Frame {
  const players = frame.players.map((marker) => {
    if (marker.side === event.side || marker.player.position !== "Goalkeeper") return marker;
    return {
      ...marker,
      x: event.side === "Home" ? 1020 : 30,
      y: Math.min(367, Math.max(313, ball.y)),
    };
  });
  return { players, ball, event };
}

// Keep the ball carrier in place and stagger markers sharing a lane.
function separateMarkers(players: Marker[], ball: Point) {
  const placed: Marker[] = [];
  const distance = (p: Point) => Math.hypot(p.x - ball.x, p.y - ball.y);
  for (const marker of [...players].sort((a, b) => distance(a) - distance(b))) {
    const lane = marker.y;
    for (let offset = 0; offset <= 680; offset += 50) {
      const open = [lane + offset, lane - offset].find(
        (y) =>
          y >= 20 && y <= 660 && placed.every((p) => Math.hypot(p.x - marker.x, p.y - y) >= 46),
      );
      if (open !== undefined) {
        marker.y = open;
        break;
      }
    }
    placed.push(marker);
  }
}

export function pitchFrames(snapshot: MatchSnapshot): Frame[] {
  const line = [...lineup(snapshot, "Home"), ...lineup(snapshot, "Away")];
  const frames: Frame[] = [];
  for (const event of snapshot.events) {
    if (event.minute !== snapshot.current_minute) continue;
    if (
      [
        "Substitution",
        "Injury",
        "YellowCard",
        "RedCard",
        "SecondYellow",
        "HalfTime",
        "FullTime",
      ].includes(event.event_type)
    )
      continue;
    const ball = actionBall(event, line);
    const players = shape(line, ball, event.side, event.player_id);
    separateMarkers(players, ball);
    const frame = { ball, players, event };
    frames.push(frame);
    const end = shotEnd(event);
    if (end) frames.push(finishShot(frame, event, end));
  }
  const last = frames[frames.length - 1];
  const restart =
    !snapshot.current_minute ||
    last?.event?.event_type === "Goal" ||
    last?.event?.event_type === "PenaltyGoal";
  const x = zones[snapshot.ball_zone] ?? 525;
  const ball = { x, y: restart ? 340 : (last?.ball.y ?? 340) };
  const players = shape(line, ball, snapshot.possession);
  if (!restart) {
    const distance = (point: Point) => Math.hypot(point.x - x, point.y - ball.y);
    const nearest = players
      .filter((p) => p.side === snapshot.possession)
      .sort((a, b) => distance(a) - distance(b))[0];
    if (nearest) {
      nearest.x = x + (snapshot.possession === "Home" ? -30 : 30);
      ball.y = nearest.y;
    }
  }
  separateMarkers(players, ball);
  frames.push({ ball, players });
  return frames;
}
