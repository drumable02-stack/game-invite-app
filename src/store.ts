import "react-native-url-polyfill/auto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";
import { useState, useEffect, createContext, useContext } from "react";
import { deadline } from "./rules";
import { games } from "./data/games";
type Ticket = { id: string; game: string; code: string; reported?: boolean };
type Own = Ticket & {
  capacity: number;
  used: number;
  paused: boolean;
  reports: number;
};
export type State = {
  coupons: { id: string; game: string; date: string }[];
  mine: Own[];
  received: Ticket[];
  counts: Record<string, number>;
};
type Local = State & { requests: object[] };
const url = process.env.EXPO_PUBLIC_SUPABASE_URL,
  key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const db =
  url && key
    ? createClient(url, key, {
        auth: { storage: AsyncStorage, detectSessionInUrl: false },
      })
    : null;
const empty: State = { coupons: [], mine: [], received: [], counts: {} };
let local: Local = {
  ...empty,
  requests: [],
  coupons: games
    .filter((g) => g.category === "hidden")
    .map((g) => ({ id: g.id, game: g.id, date: new Date().toISOString() })),
  counts: Object.fromEntries(
    games.map((g) => [g.id, g.category === "hidden" ? 1 : 3]),
  ),
};
type Args = {
  g?: string;
  i?: string;
  n?: number;
  c?: string;
  title?: string;
  note?: string;
};
type Action =
  | "create_invite"
  | "claim_invite"
  | "report_invite"
  | "toggle_pause"
  | "set_count"
  | "delete_invite"
  | "request_service";
async function mock(
  action: Action,
  { g = "", i, n = 1, c = "", title, note }: Args,
) {
  const next: Local = JSON.parse(JSON.stringify(local));
  const id = String(Date.now()),
    own = next.mine.find((t) => t.id === i);
  if (action === "create_invite")
    next.mine.unshift({
      id,
      game: g,
      code: c,
      capacity: n,
      used: 0,
      paused: false,
      reports: 0,
    });
  if (action === "claim_invite") {
    if (!next.counts[g]) throw Error();
    next.counts[g]--;
    next.received.unshift({
      id,
      game: g,
      code: games.find((x) => x.id === g)!.placeholder,
    });
  }
  if (action === "report_invite")
    next.received.find((t) => t.id === i)!.reported = true;
  if (action === "request_service") next.requests.push({ title, note });
  if (own) {
    if (action === "toggle_pause") own.paused = !own.paused;
    if (action === "set_count") own.capacity = n;
    if (action === "delete_invite")
      next.mine = next.mine.filter((t) => t !== own);
  }
  await AsyncStorage.setItem("demo-v2", JSON.stringify(next));
  local = next;
}
export function useInventory() {
  const [state, setState] = useState(empty);
  const [mode, setMode] = useState<"loading" | "local" | "online">("loading");
  useEffect(() => {
    let active = true,
      channel: ReturnType<NonNullable<typeof db>["channel"]> | undefined;
    async function start() {
      const saved = await AsyncStorage.getItem("demo-v2");
      if (saved) local = JSON.parse(saved);
      if (db) {
        if (
          !(await db.auth.getSession()).data.session &&
          (await db.auth.signInAnonymously()).error
        )
          throw Error();
        if (!active) return;
        channel = db
          .channel("stock")
          .on(
            "postgres_changes",
            { event: "UPDATE", schema: "public", table: "inventory_clock" },
            () => refresh(),
          )
          .subscribe((status) => {
            if (status === "SUBSCRIBED") void refresh();
          });
        await refresh();
      } else fallback();
    }
    function fallback() {
      if (active) {
        setState(local);
        setMode("local");
      }
    }
    async function refresh() {
      if (!db || !active) return;
      const { data, error } = await db.rpc("inventory");
      if (!active) return;
      if (error) return fallback();
      setState(data);
      setMode("online");
    }
    const timeout = setTimeout(fallback, 6000);
    start()
      .catch(fallback)
      .finally(() => clearTimeout(timeout));
    const interval = db
      ? setInterval(() => {
          if (channel) void refresh();
          else void start().catch(fallback);
        }, 30000)
      : undefined;
    return () => {
      active = false;
      clearInterval(interval);
      clearTimeout(timeout);
      if (channel) void db?.removeChannel(channel);
    };
  }, []);
  async function reveal(i: string) {
    if (mode === "local") {
      const coupon = local.coupons.find((c) => c.id === i);
      if (coupon) {
        local.coupons = local.coupons.filter((c) => c.id !== i);
        local.counts[coupon.game] = 0;
        local.received.unshift({
          id: i,
          game: coupon.game,
          code: games.find((g) => g.id === coupon.game)!.placeholder,
        });
        await AsyncStorage.setItem("demo-v2", JSON.stringify(local));
        setState({ ...local });
      }
      return [...local.received, ...local.mine].find((t) => t.id === i)!.code;
    }
    if (!db || mode !== "online") throw Error();
    const { data, error } = await db.rpc("reveal_coupon", { i });
    if (error || !data) throw Error();
    const inventory = await db.rpc("inventory");
    if (!inventory.error) setState(inventory.data);
    return String(data);
  }
  async function run(action: Action, args: Args) {
    if (
      args.g &&
      deadline(
        games.find((g) => g.id === args.g)!,
        Date.now(),
      ) === "만료"
    )
      throw Error();
    if (mode === "loading") throw Error();
    if (mode === "local" || !db) {
      await mock(action, args);
      setState(local);
      return;
    }
    const { error } = await db.rpc(action, args);
    if (error) {
      if (!error.code) {
        setMode("local");
        setState(local);
      }
      throw error;
    }
    const result = await db.rpc("inventory");
    if (result.error) throw result.error;
    setState(result.data);
  }
  return { ...state, mode, run, reveal };
}
export const Inventory = createContext<ReturnType<typeof useInventory> | null>(
  null,
);
export const useStore = () => useContext(Inventory)!;
