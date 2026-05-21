import { RecordingSegment } from "@/components/RecordingProgressBar";
import { fileStore } from "@/utils/fileStore";
import {
  getUploadConfigsForDraftIds,
  clearUploadConfigForDraft,
} from "@/utils/uploadConfig";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { generateVideoThumbnail } from "./videoThumbnails";
import * as Crypto from "expo-crypto";

export type DraftMode = "camera" | "upload";

/** Per-draft upload config (server URL + token), e.g. Pulse Vault vs Pulse Clip */
export interface DraftUploadConfig {
  server: string;
  token: string;
}

export interface Draft {
  id: string;
  mode: DraftMode;
  segments: RecordingSegment[];
  maxDurationLimitSeconds: number;
  createdAt: Date;
  lastModified: Date;
  thumbnail?: string;
  name?: string;
  /** Upload server + token for this draft (set when opened via QR); each draft can have its own server */
  uploadConfig?: DraftUploadConfig;
}

const DRAFTS_STORAGE_KEY = "recording_drafts";

/**
 * Utility class for managing draft video recordings in AsyncStorage.
 *
 * Provides CRUD operations for drafts with automatic thumbnail generation
 * and metadata management.
 */
export class DraftStorage {
  static async saveDraft(
    segments: RecordingSegment[],
    maxDurationLimitSeconds: number,
    mode: DraftMode = "camera",
    customId?: string,
    options?: {
      createdAt?: Date;
      lastModified?: Date;
    }
  ): Promise<string> {
    try {
      const existingDrafts = await this.getAllDrafts();

      // Determine target id up-front to keep thumbs in the same folder
      const targetId = customId || Crypto.randomUUID();
      let thumbnailUri: string | undefined;
      // Reuse existing thumbnail if present (e.g., redo recreate)
      const existingThumb = await fileStore.getExistingThumbnailUri(targetId);
      if (existingThumb) {
        thumbnailUri = existingThumb;
      }
      // Otherwise, generate & import a new thumbnail
      if (!thumbnailUri && segments.length > 0 && segments[0].uri) {
        console.log(
          `[DraftStorage] Generating thumbnail for draft: ${targetId}`
        );
        // Convert relative path to absolute path for thumbnail generation
        const absoluteUri = fileStore.toAbsolutePath(segments[0].uri);
        try {
          const tempThumb = await generateVideoThumbnail(absoluteUri);
          if (tempThumb) {
            await fileStore.ensureDraftDirs(targetId);
            thumbnailUri = await fileStore.importThumbnail({
              draftId: targetId,
              srcUri: tempThumb,
              name: "thumb",
            });
            console.log(
              `[DraftStorage] Thumbnail generated and imported for draft: ${targetId}`
            );
          } else {
            console.log(
              `[DraftStorage] Failed to generate thumbnail for draft: ${targetId}`
            );
          }
        } catch (thumbError) {
          // Thumbnail generation/import failed - continue without thumbnail
          // This can happen if cache was cleared and we're recovering
          console.warn(
            `[DraftStorage] Thumbnail processing failed for draft ${targetId}:`,
            thumbError
          );
          thumbnailUri = undefined;
        }
      }

      const now = new Date();
      const newDraftId = targetId;

      // Check if a draft with this ID already exists to preserve metadata
      const existingDraft = existingDrafts.find(
        (draft) => draft.id === targetId
      );

      const newDraft: Draft = {
        id: newDraftId,
        mode,
        segments,
        maxDurationLimitSeconds,
        createdAt: options?.createdAt || existingDraft?.createdAt || now,
        lastModified: options?.lastModified || now,
        thumbnail: thumbnailUri,
        name: existingDraft?.name, // Preserve existing name if present
      };

      // Replace existing draft with same ID or append new one
      const updatedDrafts = existingDrafts.filter(
        (draft) => draft.id !== newDraft.id
      );
      updatedDrafts.push(newDraft);
      await AsyncStorage.setItem(
        DRAFTS_STORAGE_KEY,
        JSON.stringify(updatedDrafts)
      );

      console.log(
        `[DraftStorage] Saved draft: ${newDraft.id} (${segments.length} segments, ${maxDurationLimitSeconds}s, mode: ${mode})`
      );
      return newDraft.id;
    } catch (error) {
      console.error("Error saving draft:", error);
      throw error;
    }
  }

  static async updateDraft(
    id: string,
    segments: RecordingSegment[],
    maxDurationLimitSeconds: number
  ): Promise<void> {
    try {
      const existingDrafts = await this.getAllDrafts();

      const updatedDrafts = existingDrafts.map((draft) =>
        draft.id === id
          ? {
              ...draft,
              segments,
              maxDurationLimitSeconds,
              lastModified: new Date(),
              // Keep existing thumbnail and name - don't regenerate
            }
          : draft
      );

      await AsyncStorage.setItem(
        DRAFTS_STORAGE_KEY,
        JSON.stringify(updatedDrafts)
      );
      console.log(
        `[DraftStorage] Updated draft: ${id} (${segments.length} segments, ${maxDurationLimitSeconds}s)`
      );
    } catch (error) {
      console.error("Error updating draft:", error);
      throw error;
    }
  }

  static async getLastModifiedDraft(mode?: DraftMode): Promise<Draft | null> {
    try {
      const drafts = await this.getAllDrafts();
      if (drafts.length === 0) return null;

      // Filter by mode if specified
      const filteredDrafts = mode
        ? drafts.filter((draft) => draft.mode === mode)
        : drafts;
      if (filteredDrafts.length === 0) return null;

      // Find the most recently modified draft
      const mostRecent = filteredDrafts.reduce((latest, current) =>
        current.lastModified.getTime() > latest.lastModified.getTime()
          ? current
          : latest
      );

      if (mostRecent) {
        // Validate the draft's files exist before returning
        const validatedDraft = await this.getDraftById(mostRecent.id, mode);
        if (validatedDraft) {
          console.log(
            `[DraftStorage] Found last modified draft: ${validatedDraft.id} (${validatedDraft.segments.length} segments, mode: ${validatedDraft.mode})`
          );
          return validatedDraft;
        } else {
          console.log(
            `[DraftStorage] Last modified draft ${mostRecent.id} is corrupted, trying next most recent`
          );
          // Try to find the next most recent valid draft
          const remainingDrafts = filteredDrafts.filter(
            (d) => d.id !== mostRecent.id
          );
          if (remainingDrafts.length > 0) {
            return this.getLastModifiedDraft(mode);
          }
        }
      }
      return null;
    } catch (error) {
      console.error("Error getting last modified draft:", error);
      return null;
    }
  }

  static async getAllDrafts(mode?: DraftMode): Promise<Draft[]> {
    try {
      const draftsJson = await AsyncStorage.getItem(DRAFTS_STORAGE_KEY);
      if (!draftsJson) return [];

      const drafts = JSON.parse(draftsJson);
      const parsedDrafts = drafts.map((draft: any) => {
        // Migrate segment duration field for backward compatibility
        let segmentMigrationCount = 0;
        const migratedSegments = (draft.segments || []).map((segment: any) => {
          // Check if migration is needed (has old field but not new field)
          const needsMigration = segment.duration !== undefined && segment.recordedDurationSeconds === undefined;
          if (needsMigration) {
            segmentMigrationCount++;
          }
          return {
            ...segment,
            recordedDurationSeconds: segment.recordedDurationSeconds ?? segment.duration,
          };
        });

        // Migrate draft duration field for backward compatibility
        const needsDraftDurationMigration = draft.totalDuration !== undefined && draft.maxDurationLimitSeconds === undefined;
        const maxDurationLimitSeconds = draft.maxDurationLimitSeconds ?? draft.totalDuration;

        // Log migrations once per draft (not per segment) to reduce log noise
        if (segmentMigrationCount > 0) {
          console.log(
            `[DraftStorage] Migrated ${segmentMigrationCount} segment(s) in draft ${draft.id}: duration → recordedDurationSeconds`
          );
        }
        if (needsDraftDurationMigration) {
          console.log(
            `[DraftStorage] Migrated draft ${draft.id}: totalDuration → maxDurationLimitSeconds`
          );
        }

        return {
          ...draft,
          createdAt: new Date(draft.createdAt),
          lastModified: new Date(draft.lastModified || draft.createdAt), // Handle existing drafts
          mode: draft.mode || "camera", // Default to camera for older drafts
          name: draft.name || undefined, // Preserve name if it exists
          maxDurationLimitSeconds,
          segments: migratedSegments,
        };
      });

      // Merge per-draft upload config (each draft can have its own server, e.g. Pulse Vault vs Pulse Clip)
      const draftIds = parsedDrafts.map((d: Draft) => d.id);
      const uploadConfigs = await getUploadConfigsForDraftIds(draftIds);
      const draftsWithConfig = parsedDrafts.map((draft: Draft) => ({
        ...draft,
        uploadConfig: uploadConfigs.get(draft.id) ?? draft.uploadConfig,
      }));

      // Filter by mode if specified
      return mode
        ? draftsWithConfig.filter((draft: Draft) => draft.mode === mode)
        : draftsWithConfig;
    } catch (error) {
      console.error("Error getting drafts:", error);
      return [];
    }
  }

  static async getDraftById(
    id: string,
    mode?: DraftMode
  ): Promise<Draft | null> {
    try {
      const drafts = await this.getAllDrafts();
      const draft = drafts.find((draft) => draft.id === id);
      // If mode is specified, check if draft matches the mode
      if (draft && mode && draft.mode !== mode) {
        console.log(
          `[DraftStorage] Draft ${id} mode mismatch: expected ${mode}, got ${draft.mode}`
        );
        return null;
      }

      if (draft) {
        // Validate that all segment files still exist
        const validSegments = [];
        for (const segment of draft.segments) {
          // Convert relative path to absolute path for validation
          const absoluteUri = fileStore.toAbsolutePath(segment.uri);
          const exists = await fileStore.validateFileExists(absoluteUri);
          if (exists) {
            validSegments.push(segment);
          } else {
            console.warn(`[DraftStorage] Segment file missing: ${segment.uri}`);
          }
        }

        // If no valid segments remain, the draft is corrupted
        if (validSegments.length === 0 && draft.segments.length > 0) {
          console.warn(
            `[DraftStorage] Draft ${id} has no valid segments, removing from storage`
          );
          await this.deleteDraft(id);
          return null;
        }

        // Update draft with valid segments only
        if (validSegments.length !== draft.segments.length) {
          console.log(
            `[DraftStorage] Updating draft ${id} with ${
              validSegments.length
            } valid segments (removed ${
              draft.segments.length - validSegments.length
            } missing)`
          );
          await this.updateDraft(id, validSegments, draft.maxDurationLimitSeconds);
          draft.segments = validSegments;
        }

        console.log(
          `[DraftStorage] Retrieved draft: ${id} (${draft.segments.length} segments, mode: ${draft.mode})`
        );
      }
      return draft || null;
    } catch (error) {
      console.error("Error getting draft by id:", error);
      return null;
    }
  }

  static async deleteDraft(
    id: string,
    options?: { keepFiles?: boolean }
  ): Promise<void> {
    try {
      // Optionally keep files (used when last-undo should allow redo)
      if (!options?.keepFiles) {
        try {
          await fileStore.deleteDraftDirectory(id);
        } catch (e) {
          // Non-fatal: proceed with metadata cleanup
        }
      }

      await clearUploadConfigForDraft(id);

      const drafts = await this.getAllDrafts();
      const updatedDrafts = drafts.filter((draft) => draft.id !== id);
      await AsyncStorage.setItem(
        DRAFTS_STORAGE_KEY,
        JSON.stringify(updatedDrafts)
      );
      console.log(
        `[DraftStorage] Deleted draft: ${id} (files ${
          options?.keepFiles ? "kept" : "deleted"
        })`
      );
    } catch (error) {
      console.error("Error deleting draft:", error);
      throw error;
    }
  }

  static async updateDraftMode(
    id: string,
    mode: DraftMode
  ): Promise<void> {
    try {
      const existingDrafts = await this.getAllDrafts();
      const updatedDrafts = existingDrafts.map((draft) =>
        draft.id === id
          ? { ...draft, mode, lastModified: new Date() }
          : draft
      );
      await AsyncStorage.setItem(
        DRAFTS_STORAGE_KEY,
        JSON.stringify(updatedDrafts)
      );
      console.log(`[DraftStorage] Updated draft mode: ${id} -> ${mode}`);
    } catch (error) {
      console.error("Error updating draft mode:", error);
      throw error;
    }
  }

  static async updateDraftName(
    id: string,
    name: string | undefined
  ): Promise<void> {
    try {
      const existingDrafts = await this.getAllDrafts();

      const updatedDrafts = existingDrafts.map((draft) =>
        draft.id === id
          ? {
              ...draft,
              name: name?.trim() || undefined,
              lastModified: new Date(),
            }
          : draft
      );

      await AsyncStorage.setItem(
        DRAFTS_STORAGE_KEY,
        JSON.stringify(updatedDrafts)
      );
      console.log(
        `[DraftStorage] Updated draft name: ${id} -> ${name || "(unnamed)"}`
      );
    } catch (error) {
      console.error("Error updating draft name:", error);
      throw error;
    }
  }
}
