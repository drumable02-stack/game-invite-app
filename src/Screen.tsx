import { deadline, afterReward } from "./rules";
import { useEffect, useState, useRef } from "react";
import {
  View,
  Text,
  ScrollView,
  TextInput,
  Image,
  Pressable,
  StyleSheet,
  Modal,
  ActivityIndicator,
  AppState,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import * as Clipboard from "expo-clipboard";
import { games, Game } from "./data/games";
import { valid } from "./validation";
import { useStore } from "./store";
import { watch } from "./ads";
const blue = "#3182F6",
  ink = "#191F28",
  red = "#E54452";
const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#F2F4F6" },
  body: {
    padding: 16,
    gap: 14,
    maxWidth: 600,
    width: "100%",
    alignSelf: "center",
    paddingBottom: 38,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  spread: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  card: { backgroundColor: "white", borderRadius: 22, padding: 18, gap: 14 },
  heading: { fontSize: 25, fontWeight: "800", color: ink, letterSpacing: -1 },
  title: { fontSize: 17, fontWeight: "700", color: ink, flexShrink: 1 },
  sub: { fontSize: 13, color: "#647084", lineHeight: 20 },
  input: {
    padding: 13,
    backgroundColor: "#F2F4F6",
    borderRadius: 13,
    color: ink,
    fontSize: 16,
  },
  shade: {
    flex: 1,
    backgroundColor: "#10192877",
    justifyContent: "center",
    padding: 22,
  },
  tile: { width: "20%", alignItems: "center", gap: 5, paddingVertical: 7 },
  logo: { width: 54, height: 54, borderRadius: 15 },
  disclaimer: {
    fontSize: 11,
    color: "#8B95A1",
    textAlign: "center",
    marginVertical: 20,
    lineHeight: 17,
  },
  small: { height: 34, width: 34, borderRadius: 10 },
});
function Button({
  label,
  on,
  small = false,
  danger = false,
  disabled = false,
}: {
  label: string;
  on: () => void;
  small?: boolean;
  danger?: boolean;
  disabled?: boolean;
}) {
  const color = danger ? red : blue;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={on}
      style={({ pressed }) => ({
        backgroundColor: small ? (danger ? "#fff1f1" : "#edf5ff") : color,
        paddingVertical: small ? 9 : 16,
        paddingHorizontal: small ? 12 : 14,
        borderRadius: small ? 11 : 15,
        opacity: disabled ? 0.38 : pressed ? 0.7 : 1,
      })}
    >
      <Text
        style={{
          textAlign: "center",
          color: small ? color : "white",
          fontSize: small ? 14 : 16,
          fontWeight: "700",
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
function Step({
  value,
  min = 1,
  change,
}: {
  value: number;
  min?: number;
  change: (n: number) => void;
}) {
  return (
    <View style={s.row}>
      <Button
        small
        label="−"
        disabled={value <= min}
        on={() => change(value - 1)}
      />
      <Text style={s.title}>{value}명</Text>
      <Button
        small
        label="＋"
        disabled={value >= 50}
        on={() => change(value + 1)}
      />
    </View>
  );
}
function find(id: string) {
  return games.find((g) => g.id === id)!;
}
function GamePreview({ game }: { game: Game }) {
  const size =
    game.exampleLayout === "portrait"
      ? { width: 176, height: 242 }
      : { width: 248, height: 163 };
  return (
    <>
      <Text style={s.title}>게임 화면 미리보기</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ maxWidth: size.width + 48 }}
        contentContainerStyle={{ gap: 12 }}
        snapToInterval={size.width + 12}
        decelerationRate="fast"
      >
        {game.examples.map((source, index) => (
          <Image
            key={index}
            source={source}
            accessibilityLabel={game.name + " 게임 화면 " + (index + 1)}
            resizeMode="contain"
            style={{ ...size, borderRadius: 16, backgroundColor: "#F6F7F8" }}
          />
        ))}
      </ScrollView>
    </>
  );
}

export default function Screen({
  page,
}: {
  page: "index" | "register" | "mine";
}) {
  const receive = page === "index",
    mine = page === "mine";
  const raw = useStore();
  const scroll = useRef<ScrollView>(null);
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const day = 86400000;
    const midnight = now + day - ((now + 9 * 3600000) % day);
    const next = Math.min(
      midnight,
      ...games
        .map((g) =>
          g.category === "event" ? Date.parse(g.expiresAt) + 1 : Infinity,
        )
        .filter((n) => n > now),
    );
    const timer = setTimeout(
      () => tick(Date.now()),
      Math.max(1, next - Date.now()),
    );
    const subscription = AppState.addEventListener("change", (status) => {
      if (status === "active") tick(Date.now());
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [now]);
  const active = (t: { game: string }) =>
    games.some((g) => g.id === t.game && deadline(g, now) !== "만료");
  const store = {
    ...raw,
    mine: raw.mine.filter(active),
    received: raw.received.filter(active),
  };
  const [filter, choose] = useState("all");
  const [revealed, reveal] = useState("");
  const [selected, select] = useState<Game>(games[0]);
  const [query, search] = useState(""),
    [code, input] = useState(""),
    [count, setCount] = useState(1);
  const [modal, show] = useState(""),
    [name, setName] = useState(""),
    [note, setNote] = useState("");
  const [toast, message] = useState(""),
    timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const job = useRef<() => Promise<void>>(async () => {});
  const busy = useRef(false);
  function tell(t: string) {
    clearTimeout(timer.current);
    message(t);
    timer.current = setTimeout(() => message(""), 2200);
  }
  async function execute(task: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    show("busy");
    try {
      await task();
    } catch {
      tell("처리하지 못했어요. 연결과 잔여 수를 확인해 주세요.");
    } finally {
      busy.current = false;
      show("");
    }
  }
  function gate(task: () => Promise<void>, remove = false) {
    job.current = task;
    show(remove ? "delete" : "ad");
  }
  async function play() {
    await execute(async () => {
      const result = await afterReward(watch, job.current);
      if (result !== true)
        tell(
          result === false
            ? "광고를 끝까지 시청해 주세요"
            : "광고를 불러올 수 없어요. Android 앱에서 다시 시도해 주세요.",
        );
    });
  }
  function couponButtons(id: string) {
    return (
      <View style={[s.row, { flexWrap: "wrap" }]}>
        <Button
          small
          label="광고 보고 보기"
          on={() =>
            gate(async () => {
              reveal(await store.reveal(id));
            })
          }
        />
        <Button
          small
          label="광고 보고 복사"
          on={() =>
            gate(async () => {
              tell(
                (await Clipboard.setStringAsync(await store.reveal(id)))
                  ? "복사 완료"
                  : "복사할 수 없어요",
              );
            })
          }
        />
      </View>
    );
  }
  function badge(g: Game) {
    const label = deadline(g, now);
    return label ? (
      <Text
        style={{
          color: "#915800",
          fontSize: 11,
          fontWeight: "700",
          backgroundColor: "#FFF0BE",
          paddingHorizontal: 6,
          paddingVertical: 3,
          borderRadius: 8,
        }}
      >
        {label}
      </Text>
    ) : null;
  }
  const normalize = (v: string) => v.toLowerCase().replace(/\s/g, "");
  const list = games.filter(
    (g) =>
      deadline(g, now) !== "만료" &&
      (filter === "all" || filter === g.category) &&
      normalize(g.name + g.short).includes(normalize(query)),
  );
  const game = list.find((g) => g === selected) ?? list[0] ?? games[0];
  useEffect(() => {
    input("");
    setCount(1);
  }, [game.id]);
  const hidden = game.category === "hidden";
  const coupons = store.coupons.filter((t) => t.game === game.id);
  const left = store.counts[game.id] || 0;
  const latest = store.received.find((t) => t.game === game.id);
  function ticket(t: typeof latest) {
    if (!t) return null;
    const locked = find(t.game).category === "hidden";
    return (
      <View style={s.card}>
        <View style={s.row}>
          <Image style={s.small} source={find(t.game).logo} />
          <Text style={s.title}>{find(t.game).name}</Text>
        </View>
        {locked ? (
          couponButtons(t.id)
        ) : (
          <Text
            selectable
            style={{ color: ink, fontSize: 17, fontWeight: "600" }}
          >
            {t.code}
          </Text>
        )}
        <View style={s.spread}>
          {!locked && (
            <Button
              small
              label="광고 보고 복사"
              on={() =>
                gate(async () => {
                  try {
                    tell(
                      (await Clipboard.setStringAsync(t.code))
                        ? "복사 완료"
                        : "복사할 수 없어요",
                    );
                  } catch {
                    tell("복사할 수 없어요");
                  }
                })
              }
            />
          )}
          <Button
            small
            danger
            label={t.reported ? "신고 완료" : "신고하기"}
            disabled={t.reported}
            on={() =>
              gate(async () => {
                await store.run("report_invite", { i: t.id });
                tell("신고를 접수했어요");
              })
            }
          />
        </View>
      </View>
    );
  }
  const ok = valid(game.codeType, code);
  return (
    <SafeAreaView edges={["top", "left", "right"]} style={s.page}>
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={s.body}
      >
        <View style={s.spread}>
          <Text style={s.heading}>
            {mine ? "내 초대장" : receive ? "초대장 받기" : "초대장 등록"}
          </Text>
          <Text style={[s.sub, { color: blue }]}>
            {store.mode === "local"
              ? "로컬 테스트"
              : store.mode === "loading"
                ? "연결 중"
                : "● 실시간"}
          </Text>
        </View>
        {!mine && (
          <>
            {receive && (
              <View
                style={[
                  s.row,
                  {
                    backgroundColor: "white",
                    borderRadius: 16,
                    paddingHorizontal: 14,
                  },
                ]}
              >
                <Ionicons name="search" size={21} color="#8391A5" />
                <TextInput
                  value={query}
                  onChangeText={search}
                  placeholder="게임 이름 검색"
                  placeholderTextColor="#8491a4"
                  style={{
                    flex: 1,
                    minWidth: 0,
                    height: 50,
                    color: ink,
                    fontSize: 16,
                  }}
                />
                {!!query && (
                  <Pressable
                    hitSlop={10}
                    accessibilityLabel="검색어 지우기"
                    onPress={() => search("")}
                  >
                    <Text
                      numberOfLines={1}
                      style={{ width: 24, color: "#65748a" }}
                    >
                      ✕
                    </Text>
                  </Pressable>
                )}
              </View>
            )}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 6 }}
            >
              {["all", "always", "event", "hidden"].map((key, i) => (
                <Pressable
                  key={key}
                  accessibilityState={{ selected: key === filter }}
                  onPress={() => {
                    choose(key);
                    input("");
                    search("");
                    setCount(1);
                  }}
                  style={{
                    padding: 10,
                    borderRadius: 18,
                    backgroundColor: key === filter ? blue : "white",
                  }}
                >
                  <Text
                    style={{
                      color: key === filter ? "white" : ink,
                      fontSize: 13,
                      fontWeight: "600",
                    }}
                  >
                    {["전체", "🟢 상시 초대", "🟡 이벤트", "🎁 히든코드"][i]}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
              {list.map((g) => (
                <Pressable
                  key={g.id}
                  style={s.tile}
                  accessibilityLabel={g.name}
                  accessibilityState={{ selected: g === game }}
                  onPress={() => {
                    select(g);
                    input("");
                    search("");
                  }}
                >
                  <Image
                    source={g.logo}
                    resizeMode="contain"
                    style={[
                      s.logo,
                      g === game && { borderWidth: 3, borderColor: blue },
                    ]}
                  />
                  <Text
                    adjustsFontSizeToFit
                    numberOfLines={1}
                    style={{
                      fontSize: 11,
                      maxWidth: "98%",
                      fontWeight: "600",
                      color: g === game ? blue : ink,
                    }}
                  >
                    {g.short}
                  </Text>
                  {badge(g)}
                </Pressable>
              ))}
              <Pressable style={s.tile} onPress={() => show("suggest")}>
                <View
                  style={[
                    s.logo,
                    {
                      borderWidth: 1.5,
                      borderColor: "#a1afc1",
                      borderStyle: "dashed",
                      alignItems: "center",
                      justifyContent: "center",
                    },
                  ]}
                >
                  <Text style={{ fontSize: 24, color: "#748399" }}>?</Text>
                </View>
                <Text style={{ fontSize: 11, color: "#58667a" }}>
                  게임 제안
                </Text>
              </Pressable>
            </View>
            {!list.length ? (
              <Text style={s.sub}>표시할 게임이 없어요.</Text>
            ) : receive ? (
              <>
                <View style={s.card}>
                  <View style={s.spread}>
                    <Text style={s.title}>{game.name}</Text>
                    {badge(game)}
                    <Text style={{ color: blue, fontWeight: "700" }}>
                      {hidden ? "등록" : "잔여"} {left}건
                    </Text>
                  </View>
                  <View
                    style={[
                      s.row,
                      {
                        backgroundColor: "#f6f8fb",
                        padding: 13,
                        borderRadius: 14,
                        alignItems: "flex-start",
                      },
                    ]}
                  >
                    {[game.myReward, game.friendReward].map((v, i) => (
                      <View key={i} style={{ flex: 1, gap: 4 }}>
                        <Text style={s.sub}>
                          {hidden
                            ? i
                              ? "보상"
                              : "쿠폰 종류"
                            : i
                              ? "친구 보상"
                              : "내 보상"}
                        </Text>
                        <Text
                          style={{ color: i ? blue : ink, fontWeight: "700" }}
                        >
                          {v}
                        </Text>
                      </View>
                    ))}
                  </View>
                  <View>
                    <Text
                      style={{ fontWeight: "700", color: ink, marginBottom: 4 }}
                    >
                      게임 내 입력 방법
                    </Text>
                    <Text style={s.sub}>{game.inputGuide}</Text>
                  </View>
                  <GamePreview key={game.id} game={game} />
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    snapToInterval={248}
                    decelerationRate="fast"
                  >
                    {game.useCases.map((v, i) => (
                      <View
                        key={i}
                        style={{
                          width: 238,
                          marginRight: 10,
                          padding: 15,
                          borderRadius: 14,
                          backgroundColor: "#EBF4FF",
                          gap: 7,
                        }}
                      >
                        <Text style={{ color: blue, fontWeight: "700" }}>
                          활용 방법 {i + 1} / 2
                        </Text>
                        <Text style={{ lineHeight: 20, color: ink }}>{v}</Text>
                      </View>
                    ))}
                  </ScrollView>
                  <Text style={s.sub}>
                    보상과 메뉴는 이벤트 기간과 참여 조건에 따라 달라질 수
                    있어요.
                  </Text>
                  {hidden ? (
                    <>
                      <Text style={s.title}>최신 히든코드</Text>
                      <Text style={s.sub}>
                        보기 또는 복사 시 1회 배정돼요. 받은 코드는 내
                        초대장에서 다시 확인할 수 있어요.
                      </Text>
                      {!coupons.length && (
                        <Text style={s.sub}>등록된 코드가 없어요.</Text>
                      )}
                      {coupons.map((c, index) => (
                        <View key={c.id} style={{ gap: 8 }}>
                          <Text style={s.sub}>
                            🔒 #{coupons.length - index} ·{" "}
                            {new Date(c.date).toLocaleDateString()} 등록
                          </Text>
                          {couponButtons(c.id)}
                        </View>
                      ))}
                    </>
                  ) : (
                    <Button
                      disabled={!left}
                      label={
                        left
                          ? "광고 보고 " +
                            (game.codeType === "link"
                              ? "링크"
                              : game.codeType === "both"
                                ? "코드/링크"
                                : "코드") +
                            " 받기"
                          : "대기 중인 초대장이 없어요"
                      }
                      on={() =>
                        gate(async () => {
                          await store.run("claim_invite", { g: game.id });
                          tell("초대장을 받았어요");
                          setTimeout(
                            () =>
                              scroll.current?.scrollToEnd({ animated: true }),
                            150,
                          );
                        })
                      }
                    />
                  )}
                </View>
                {ticket(latest)}
              </>
            ) : (
              <View style={s.card}>
                <Text style={s.title}>{game.name}</Text>
                {badge(game)}
                <Text style={s.sub}>
                  {hidden ? "히든코드 제보 · 1회성 " : "초대 "}
                  {game.codeType === "link"
                    ? "링크"
                    : game.codeType === "both"
                      ? "코드 또는 링크"
                      : "코드"}
                </Text>
                <TextInput
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={code}
                  onChangeText={input}
                  style={s.input}
                  placeholder={game.placeholder}
                  placeholderTextColor="#8894a6"
                />
                {!!code && !ok && (
                  <Text style={{ color: red }}>
                    공백 없이{" "}
                    {game.codeType === "link"
                      ? "https:// 링크"
                      : game.codeType === "both"
                        ? "4자 이상 영숫자 코드 또는 https:// 링크"
                        : "4자 이상 영숫자 코드 (#, - 허용)"}
                    를 입력해 주세요.
                  </Text>
                )}
                {!hidden && (
                  <View style={s.spread}>
                    <Text style={s.sub}>모집 인원 (1~50명)</Text>
                    <Step value={count} change={setCount} />
                  </View>
                )}
                <Button
                  label={
                    hidden
                      ? "광고 보고 히든코드 제보·등록"
                      : "광고 보고 초대장 등록"
                  }
                  disabled={!ok || store.mode === "loading"}
                  on={() =>
                    gate(async () => {
                      await store.run("create_invite", {
                        g: game.id,
                        c: code,
                        n: hidden ? 1 : count,
                      });
                      input("");
                      setCount(1);
                      tell("내 초대장에 등록했어요");
                    })
                  }
                />
              </View>
            )}
          </>
        )}
        {mine && (
          <>
            <View style={[s.card, s.spread]}>
              <Text style={s.title}>등록한 수 {store.mine.length}</Text>
              <Text style={[s.title, { color: blue }]}>
                받은 수 {store.received.length}
              </Text>
            </View>
            <Text style={s.title}>등록한 초대장</Text>
            {!store.mine.length && (
              <Text style={s.sub}>아직 등록한 초대장이 없어요.</Text>
            )}
            {store.mine.map((t) => (
              <View key={t.id} style={s.card}>
                <View style={s.row}>
                  <Image style={s.small} source={find(t.game).logo} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.title}>{find(t.game).name}</Text>
                    {find(t.game).category === "hidden" ? (
                      <Text style={s.sub}>1회성 히든코드</Text>
                    ) : (
                      <Text selectable numberOfLines={1} style={s.sub}>
                        {t.code}
                      </Text>
                    )}
                  </View>
                </View>
                {find(t.game).category === "hidden" && couponButtons(t.id)}
                <View style={s.spread}>
                  <Text style={s.sub}>
                    {find(t.game).category === "hidden"
                      ? (t.paused
                          ? "일시정지"
                          : t.used === t.capacity
                            ? "등록 완료"
                            : "등록 중") +
                        " · " +
                        t.used +
                        "회 조회"
                      : (t.paused
                          ? "일시정지"
                          : t.used === t.capacity
                            ? "모집 완료"
                            : "모집 중") +
                        " · " +
                        t.used +
                        "명 배정"}
                  </Text>
                  {find(t.game).category === "hidden" ? null : (
                    <Step
                      value={t.capacity}
                      min={Math.max(1, t.used)}
                      change={(n) =>
                        gate(() => store.run("set_count", { i: t.id, n }))
                      }
                    />
                  )}
                </View>
                <View style={s.spread}>
                  <Button
                    small
                    disabled={t.reports >= 3}
                    label={
                      t.reports >= 3
                        ? "신고로 정지됨"
                        : t.paused
                          ? "재개"
                          : "일시정지"
                    }
                    on={() =>
                      gate(() => store.run("toggle_pause", { i: t.id }))
                    }
                  />
                  <Button
                    small
                    danger
                    label="삭제"
                    on={() =>
                      gate(() => store.run("delete_invite", { i: t.id }), true)
                    }
                  />
                </View>
              </View>
            ))}
            <Text style={s.title}>받은 초대장</Text>
            {!store.received.length && (
              <Text style={s.sub}>아직 받은 초대장이 없어요.</Text>
            )}
            {store.received.map((t) => (
              <View key={t.id}>{ticket(t)}</View>
            ))}
          </>
        )}
        {receive && (
          <Text style={s.disclaimer}>
            본 앱은 각 게임사와 제휴·관련 없는 비공식 사용자 커뮤니티이며, 표시된 게임명·로고·이미지의 권리는 각 권리자에게 있습니다.
          </Text>
        )}
      </ScrollView>
      {!!toast && (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            bottom: 16,
            alignSelf: "center",
            padding: 14,
            borderRadius: 16,
            backgroundColor: ink,
          }}
        >
          <Text style={{ color: "white" }}>{toast}</Text>
        </View>
      )}
      <Modal
        transparent
        visible={!!modal || !!revealed}
        onRequestClose={() => modal !== "busy" && (reveal(""), show(""))}
      >
        <View style={s.shade}>
          <View
            style={[
              s.card,
              { width: "100%", maxWidth: 420, alignSelf: "center" },
            ]}
          >
            {revealed ? (
              <>
                <Text style={s.title}>히든코드</Text>
                <Text style={s.title}>{revealed}</Text>
                <Button label="닫기" on={() => reveal("")} />
              </>
            ) : modal === "busy" ? (
              <ActivityIndicator color={blue} />
            ) : (
              <>
                {modal === "suggest" ? (
                  <>
                    <Text style={s.title}>게임 제안</Text>
                    <TextInput
                      style={s.input}
                      placeholder="게임 이름"
                      maxLength={60}
                      value={name}
                      onChangeText={setName}
                    />
                    <TextInput
                      style={s.input}
                      placeholder="보상이나 요청 메모"
                      multiline
                      maxLength={500}
                      value={note}
                      onChangeText={setNote}
                    />
                    <Button
                      label="제안 보내기"
                      disabled={!name.trim()}
                      on={() =>
                        gate(async () => {
                          await store.run("request_service", {
                            title: name.trim(),
                            note,
                          });
                          setName("");
                          setNote("");
                          tell(
                            store.mode === "local"
                              ? "기기에 저장했어요"
                              : "제안을 보냈어요",
                          );
                        })
                      }
                    />
                  </>
                ) : modal === "delete" ? (
                  <>
                    <Text style={s.title}>초대장을 삭제할까요?</Text>
                    <Button danger label="삭제 확인" on={() => show("ad")} />
                  </>
                ) : (
                  <>
                    <Text style={s.title}>광고를 보고 진행할까요?</Text>
                    <Text style={s.sub}>
                      시청을 끝내면 요청한 작업이 완료돼요.
                    </Text>
                    <Button label="광고 보기" on={play} />
                  </>
                )}
                <Button small label="취소" on={() => show("")} />
              </>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
