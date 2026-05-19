import { Colors } from "@/constants/Colors";
import { useColorScheme } from "@/hooks/useColorScheme";
import { Draft, DraftStorage } from "@/utils/draftStorage";
import { fileStore } from "@/utils/fileStore";
import { storeUploadConfigForDraft } from "@/utils/uploadConfig";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function UploadChooserScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme() ?? "light";
  const colors = Colors[colorScheme];

  const { server, videoid, token } = useLocalSearchParams<{
    server?: string;
    videoid?: string;
    token?: string;
  }>();

  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [loading, setLoading] = useState(true);

  const goToCamera = useCallback(
    (params: {
      draftId: string;
      videoid: string;
      server: string;
      token?: string;
    }) => {
      router.replace({
        pathname: "/(camera)/shorts",
        params: {
          mode: "upload",
          draftId: params.draftId,
          videoid: params.videoid,
          server: params.server,
          ...(params.token && { token: params.token }),
        },
      });
    },
    []
  );

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const all = await DraftStorage.getAllDrafts();
        const usable = all
          .filter((d) => d.segments && d.segments.length > 0)
          .sort(
            (a, b) => b.lastModified.getTime() - a.lastModified.getTime()
          );
        if (cancelled) return;

        if (usable.length === 0 && server && videoid) {
          goToCamera({
            draftId: videoid,
            videoid,
            server,
            token: token ?? undefined,
          });
          return;
        }

        setDrafts(usable);
      } catch (error) {
        console.error("[UploadChooser] Failed to load drafts:", error);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [server, videoid, token, goToCamera]);

  const handleRecordNew = () => {
    if (!server || !videoid) return;
    goToCamera({
      draftId: videoid,
      videoid,
      server,
      token: token ?? undefined,
    });
  };

  const handlePickDraft = async (draft: Draft) => {
    if (!server || !videoid) return;
    try {
      await storeUploadConfigForDraft(draft.id, server, token ?? undefined);
      if (draft.mode !== "upload") {
        await DraftStorage.updateDraftMode(draft.id, "upload");
      }
    } catch (error) {
      console.error("[UploadChooser] Failed to bind draft to deeplink:", error);
    }
    goToCamera({
      draftId: draft.id,
      videoid,
      server,
      token: token ?? undefined,
    });
  };

  const handleCancel = () => {
    router.replace("/(tabs)");
  };

  const displayServer = useMemo(() => {
    if (!server) return "";
    return server.replace(/^https?:\/\//, "").replace(/\/$/, "");
  }, [server]);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: { flex: 1, backgroundColor: colors.background },
        header: {
          paddingHorizontal: 20,
          paddingTop: insets.top + 12,
          paddingBottom: 20,
        },
        topRow: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 16,
        },
        cancelButton: { padding: 4 },
        cancelText: {
          color: colors.selection,
          fontSize: 16,
          fontWeight: "600",
        },
        spacer: { width: 60 },
        title: {
          color: colors.text,
          fontSize: 26,
          fontWeight: "700",
          marginBottom: 6,
        },
        subtitle: {
          color: colors.secondaryText,
          fontSize: 15,
          lineHeight: 20,
        },
        serverChip: {
          marginTop: 14,
          flexDirection: "row",
          alignItems: "center",
          alignSelf: "flex-start",
          gap: 6,
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderRadius: 999,
          backgroundColor: colors.inputBackground,
        },
        serverChipText: {
          color: colors.text,
          fontSize: 13,
          fontWeight: "500",
          maxWidth: 240,
        },
        section: {
          paddingHorizontal: 20,
        },
        sectionRecord: {
          marginBottom: 4,
        },
        sectionExisting: {
          marginTop: 28,
        },
        sectionLabel: {
          color: colors.secondaryText,
          fontSize: 12,
          fontWeight: "700",
          textTransform: "uppercase",
          letterSpacing: 0.8,
          marginBottom: 10,
        },
        sectionCount: {
          color: colors.secondaryText,
          fontSize: 12,
          fontWeight: "500",
          textTransform: "none",
          letterSpacing: 0,
        },
        // Card shared by both Record-new and Draft items so the two sections
        // read as parallel choices instead of "CTA + list".
        card: {
          backgroundColor: colors.surface,
          borderRadius: 10,
          marginBottom: 8,
          borderWidth: 1,
          borderColor: colors.border,
        },
        cardContent: {
          flexDirection: "row",
          alignItems: "center",
          padding: 12,
        },
        recordLogoWrap: {
          width: 36,
          marginRight: 14,
          marginLeft: 7,
          alignItems: "center",
          justifyContent: "center",
        },
        recordLogo: {
          width: 32,
          height: 20,
        },
        thumbnail: {
          width: 50,
          height: 50,
          borderRadius: 6,
          backgroundColor: colors.border,
          marginRight: 10,
        },
        thumbnailFallback: {
          width: 50,
          height: 50,
          borderRadius: 6,
          backgroundColor: colors.inputBackground,
          marginRight: 10,
          alignItems: "center",
          justifyContent: "center",
        },
        cardInfo: { flex: 1 },
        cardTitle: {
          fontSize: 16,
          fontWeight: "700",
          color: colors.text,
          marginBottom: 2,
        },
        cardSubtitle: {
          fontSize: 13,
          color: colors.secondaryText,
          lineHeight: 16,
        },
        draftMeta: {
          fontSize: 14,
          fontWeight: "600",
          color: colors.text,
          marginBottom: 2,
        },
        rebindRow: {
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          marginTop: 4,
        },
        rebindText: {
          fontSize: 12,
          color: colors.secondaryText,
          flex: 1,
          fontStyle: "italic",
        },
        chevron: { marginLeft: 8 },
        listContent: {
          paddingBottom: insets.bottom + 24,
        },
      }),
    [colors, insets.top, insets.bottom]
  );

  const formatDuration = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s.toString().padStart(2, "0")}`;
  };

  const formatDate = (date: Date) => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    const dateOnly = new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate()
    );
    const timeString = date.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
    if (dateOnly.getTime() === today.getTime()) return `Today, ${timeString}`;
    if (dateOnly.getTime() === yesterday.getTime())
      return `Yesterday, ${timeString}`;
    return `${date.toLocaleDateString([], {
      month: "short",
      day: "numeric",
    })}, ${timeString}`;
  };

  const getDuration = (draft: Draft) =>
    draft.segments.reduce((acc, s) => {
      const trimmed =
        s.trimStartTimeMs !== undefined && s.trimEndTimeMs !== undefined;
      return (
        acc +
        (trimmed
          ? (s.trimEndTimeMs! - s.trimStartTimeMs!) / 1000
          : s.recordedDurationSeconds)
      );
    }, 0);

  const renderDraftItem = ({ item }: { item: Draft }) => {
    const totalSeconds = getDuration(item);
    const alreadyBound =
      item.mode === "upload" && !!item.uploadConfig?.server;
    return (
      <TouchableOpacity
        style={[styles.card, { marginHorizontal: 20 }]}
        activeOpacity={0.6}
        onPress={() => handlePickDraft(item)}
      >
        <View style={styles.cardContent}>
          {item.thumbnail ? (
            <Image
              source={{ uri: fileStore.toAbsolutePath(item.thumbnail) }}
              style={styles.thumbnail}
            />
          ) : (
            <View style={styles.thumbnailFallback}>
              <MaterialIcons
                name="videocam"
                size={22}
                color={colors.secondaryText}
              />
            </View>
          )}
          <View style={styles.cardInfo}>
            {item.name ? (
              <Text style={styles.cardTitle}>{item.name}</Text>
            ) : null}
            <Text style={styles.draftMeta}>
              {item.segments.length} segment
              {item.segments.length !== 1 ? "s" : ""} •{" "}
              {formatDuration(Math.round(totalSeconds))}
            </Text>
            <Text style={styles.cardSubtitle}>{formatDate(item.lastModified)}</Text>
            {alreadyBound && (
              <View style={styles.rebindRow}>
                <MaterialIcons
                  name="link"
                  size={12}
                  color={colors.secondaryText}
                />
                <Text style={styles.rebindText} numberOfLines={1}>
                  Will rebind from {item.uploadConfig!.server.replace(/^https?:\/\//, "")}
                </Text>
              </View>
            )}
          </View>
          <MaterialIcons
            name="chevron-right"
            size={22}
            color={colors.secondaryText}
            style={styles.chevron}
          />
        </View>
      </TouchableOpacity>
    );
  };

  const ListHeader = () => (
    <>
      <View style={styles.header}>
        <View style={styles.topRow}>
          <TouchableOpacity style={styles.cancelButton} onPress={handleCancel}>
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
          <View style={styles.spacer} />
        </View>
        <Text style={styles.title}>Choose what to upload</Text>
        <Text style={styles.subtitle}>
          Record a new video or upload one of your saved drafts to this server.
        </Text>
        {displayServer ? (
          <View style={styles.serverChip}>
            <MaterialIcons name="link" size={14} color={colors.text} />
            <Text style={styles.serverChipText} numberOfLines={1}>
              {displayServer}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={[styles.section, styles.sectionRecord]}>
        <Text style={styles.sectionLabel}>Record</Text>
        <TouchableOpacity
          style={styles.card}
          activeOpacity={0.6}
          onPress={handleRecordNew}
        >
          <View style={styles.cardContent}>
            <View style={styles.recordLogoWrap}>
              <Image
                source={require("@/assets/images/pulse-logo.png")}
                style={styles.recordLogo}
                resizeMode="contain"
              />
            </View>
            <View style={styles.cardInfo}>
              <Text style={styles.cardTitle}>Start a new recording</Text>
              <Text style={styles.cardSubtitle}>
                Open the camera with this server pre-configured.
              </Text>
            </View>
            <MaterialIcons
              name="chevron-right"
              size={22}
              color={colors.secondaryText}
              style={styles.chevron}
            />
          </View>
        </TouchableOpacity>
      </View>

      {drafts.length > 0 && (
        <View style={[styles.section, styles.sectionExisting]}>
          <Text style={styles.sectionLabel}>
            Existing drafts{" "}
            <Text style={styles.sectionCount}>
              ({drafts.length})
            </Text>
          </Text>
        </View>
      )}
    </>
  );

  if (loading) {
    return (
      <View style={[styles.container, { alignItems: "center", justifyContent: "center" }]}>
        <ActivityIndicator size="large" color={colors.selection} />
      </View>
    );
  }

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.listContent}
      data={drafts}
      keyExtractor={(d) => d.id}
      renderItem={renderDraftItem}
      ListHeaderComponent={ListHeader}
    />
  );
}
