import AsyncStorage from "@react-native-async-storage/async-storage";
import * as React from "react";

const DELETE_DRAFT_STORAGE_KEY = "deleteDraftAfterUpload";

export function useDeleteDraftPreference() {
  const [deleteDraftOnDone, setDeleteDraftOnDone] = React.useState(true);
  const [isLoading, setIsLoading] = React.useState(true);

  React.useEffect(() => {
    async function loadPreference() {
      try {
        const saved = await AsyncStorage.getItem(DELETE_DRAFT_STORAGE_KEY);
        if (saved === "true" || saved === "false") {
          setDeleteDraftOnDone(saved === "true");
        }
      } catch (error) {
        console.error("Error loading delete-draft preference:", error);
      } finally {
        setIsLoading(false);
      }
    }

    loadPreference();
  }, []);

  const updateDeleteDraftOnDone = React.useCallback(async (value: boolean) => {
    try {
      setDeleteDraftOnDone(value);
      await AsyncStorage.setItem(DELETE_DRAFT_STORAGE_KEY, value ? "true" : "false");
    } catch (error) {
      console.error("Error saving delete-draft preference:", error);
      setDeleteDraftOnDone(value);
    }
  }, []);

  return {
    deleteDraftOnDone,
    updateDeleteDraftOnDone,
    isLoading,
  };
}
