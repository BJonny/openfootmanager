import { useId, useLayoutEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { parseColor, readableInk } from "../../lib/colorContrast";
import { getEventTypeLabel, getPlayerName } from "./helpers";
import type { MatchPace } from "./MatchSpeedControl";
import { pitchFrames, type Point } from "./pitchFrames";
import { type MatchSnapshot, SPEED_MS } from "./types";

interface LivePitchProps {
  snapshot: MatchSnapshot;
  numbers: Map<string, number>;
  homeColor: string;
  awayColor: string;
  running: boolean;
  pace: MatchPace;
}

function Field() {
  const id = useId();
  return (
    <g>
      <defs>
        <pattern id={id} width="150" height="680" patternUnits="userSpaceOnUse">
          <rect width="75" height="680" className="fill-white/5" />
        </pattern>
        <pattern id={`${id}net`} width="6" height="6" patternUnits="userSpaceOnUse">
          <path d="M0 6V0H6" fill="none" className="stroke-white/70" />
        </pattern>
        <radialGradient id={`${id}grass`} r="72%">
          <stop stopColor="var(--color-primary-600)" />
          <stop offset="1" stopColor="var(--color-primary-900)" />
        </radialGradient>
      </defs>
      <rect x="-45" y="-35" width="1140" height="750" rx="20" fill={`url(#${id}grass)`} />
      <rect width="1050" height="680" fill={`url(#${id})`} />
      <g fill="none" className="stroke-white/70" strokeWidth="2.5">
        <path d="M0 0H1050V680H0Z M525 0V680" />
        <circle cx="525" cy="340" r="91.5" />
        <circle cx="525" cy="340" r="3" className="fill-white" />
        {["translate(0)", "translate(1050) scale(-1 1)"].map((transform) => (
          <g key={transform} transform={transform}>
            <path d="M0 138.4H165V541.6H0 M0 248.4H55V431.6H0 M165 267A91.5 91.5 0 0 1 165 413" />
            <circle cx="110" cy="340" r="3" className="fill-white" />
            <path d="M0 10A10 10 0 0 0 10 0 M0 670A10 10 0 0 1 10 680" />
            <rect x="-24" y="303.4" width="24" height="73.2" fill={`url(#${id}net)`} />
            <path d="M0 303.4V376.6" strokeWidth="5" className="stroke-white" />
          </g>
        ))}
      </g>
    </g>
  );
}

function translate({ x, y }: Point) {
  return `translate(${x}px, ${y}px)`;
}

type Frames = ReturnType<typeof pitchFrames>;

// The match clock owns the next minute. Animate only the interval between its snapshots.
function usePlayback(minute: number, frames: Frames, running: boolean, pace: MatchPace) {
  const layer = useRef<SVGGElement>(null);
  const previous = useRef<{ minute: number; frame: Frames[number] } | null>(null);
  const animations = useRef<Animation[]>([]);

  useLayoutEffect(() => {
    const prior = previous.current;
    previous.current = { minute, frame: frames[frames.length - 1] };
    const group = layer.current;
    if (
      !prior ||
      prior.minute >= minute ||
      !group ||
      !running ||
      pace === "instant" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const start = prior.frame;
    const duration = SPEED_MS[pace];
    const move = (element: Element, points: Point[]) => {
      if (!element.animate) return;
      const keyframes = points.map((point) => ({
        transform: translate(point),
        easing: point.x < 0 || point.x > 1050 ? "steps(1,end)" : "ease-in-out",
      }));
      animations.current.push(element.animate(keyframes, { duration }));
    };
    frames[0].players.forEach(({ player }, index) => {
      const from = start.players.find((marker) => marker.player.id === player.id);
      if (from) move(group.children[index], [from, ...frames.map((frame) => frame.players[index])]);
    });
    if (group.lastElementChild)
      move(group.lastElementChild, [start.ball, ...frames.map((frame) => frame.ball)]);
    return () => {
      for (const animation of animations.current) animation.cancel();
      animations.current = [];
    };
  }, [minute, frames, pace]);

  useLayoutEffect(() => {
    for (const animation of animations.current) {
      if (!running) animation.pause();
      else if (animation.playState === "paused") animation.play();
    }
  }, [running]);
  return layer;
}

function TeamKey({ color, name, home }: { color: string; name: string; home: boolean }) {
  return (
    <div className={`flex min-w-0 items-center gap-2 ${home ? "" : "flex-row-reverse"}`}>
      <span
        className={`h-4 w-4 shrink-0 border-2 border-white ${home ? "rounded-full" : "rounded-sm"}`}
        style={{ backgroundColor: color }}
      />
      <span className="truncate">{name}</span>
      {home ? (
        <ArrowRight aria-hidden="true" size={16} />
      ) : (
        <ArrowLeft aria-hidden="true" size={16} />
      )}
    </div>
  );
}

export function LivePitch({
  snapshot,
  numbers,
  homeColor,
  awayColor,
  running,
  pace,
}: LivePitchProps) {
  const { t } = useTranslation();
  const frames = useMemo(() => pitchFrames(snapshot), [snapshot]);
  const layer = usePlayback(snapshot.current_minute, frames, running, pace);
  const { players, ball } = frames[frames.length - 1];
  const { home_team: home, away_team: away } = snapshot;
  const colors = {
    Home: parseColor(homeColor) ? homeColor : "seagreen",
    Away: parseColor(awayColor) ? awayColor : "indigo",
  };
  const inks = { Home: readableInk([colors.Home]), Away: readableInk([colors.Away]) };
  const events = snapshot.events.filter((event) => event.minute === snapshot.current_minute);
  const goal = events.find(
    (event) => event.event_type === "Goal" || event.event_type === "PenaltyGoal",
  );
  const significant =
    goal ??
    events.find((event) =>
      [
        "PenaltyMiss",
        "ShotSaved",
        "ShotOffTarget",
        "ShotBlocked",
        "RedCard",
        "SecondYellow",
      ].includes(event.event_type),
    );
  const action = significant ?? events[events.length - 1];
  const team = snapshot.possession === "Home" ? home : away;

  return (
    <div className="mx-auto flex h-full min-h-80 max-w-7xl flex-col rounded-xl bg-chrome p-3 text-chrome-fg shadow-lg">
      <div className="flex items-center justify-between gap-6 px-2 pb-3 font-heading text-sm font-bold uppercase tracking-wider">
        <TeamKey color={colors.Home} name={home.name} home />
        <TeamKey color={colors.Away} name={away.name} home={false} />
      </div>
      <svg
        viewBox="-45 -35 1140 750"
        className="min-h-0 w-full flex-1"
        role="img"
        aria-label={`${home.name} – ${away.name}. ${t("match.possession")}: ${team.name}`}
      >
        <title>{t("match.pitch2d")}</title>
        <Field />
        <g ref={layer}>
          {players.map((marker) => {
            const { player, side } = marker;
            const radius = side === "Home" ? 22 : 7;
            const number = numbers.get(player.id);
            return (
              <g key={player.id} style={{ transform: translate(marker) }}>
                <title>{player.name}</title>
                <rect
                  x="-23"
                  y="-18"
                  width="46"
                  height="46"
                  rx={radius}
                  className="fill-navy-900/40"
                />
                {player.id === action?.player_id && (
                  <circle r="30" fill="none" className="stroke-accent-400" strokeWidth="4" />
                )}
                <rect
                  x="-21"
                  y="-21"
                  width="42"
                  height="42"
                  rx={radius}
                  fill={colors[side]}
                  className="stroke-white"
                  strokeWidth="3"
                />
                <text
                  y="8"
                  textAnchor="middle"
                  fill={inks[side]}
                  className="font-heading text-2xl font-bold"
                >
                  {number ?? player.name.trim().slice(0, 2).toUpperCase()}
                </text>
              </g>
            );
          })}
          <g style={{ transform: translate(ball) }}>
            <circle cy="5" r="12" className="fill-navy-900/50" />
            <circle r="11" className="fill-white stroke-navy-900" strokeWidth="2.5" />
            <path d="M0 -5 5 -1 3 4H-3L-5 -1Z" className="fill-navy-900" />
          </g>
        </g>
      </svg>
      <div className="flex items-center justify-between gap-4 px-2 pt-3 text-sm">
        <div className="flex min-w-0 items-center gap-3">
          <span className="rounded bg-navy-600 px-2 py-1 font-heading font-bold tabular-nums">
            {snapshot.current_minute}′
          </span>
          <span role="status" className="sr-only">
            {significant &&
              `${getEventTypeLabel(significant.event_type, t)} ${getPlayerName(snapshot, significant.player_id)}`}
          </span>
          {action && (
            <>
              <span className="font-heading font-bold uppercase tracking-wider text-accent-300">
                {getEventTypeLabel(action.event_type, t)}
              </span>
              <span className="truncate">{getPlayerName(snapshot, action.player_id)}</span>
            </>
          )}
        </div>
        <div className="min-w-0 truncate text-right">
          <span className="text-chrome-fg-muted">{t("match.possession")}</span> · {team.name}
        </div>
      </div>
    </div>
  );
}
