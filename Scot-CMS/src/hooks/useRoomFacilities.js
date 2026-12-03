// src/hooks/useRoomFacilities.js
// Real-time subscription hook for admin-managed classroom equipment tags & capacity specs.

import { useEffect, useState, useCallback } from 'react';
import {
  mergeRoomFacilities,
  subscribeToRoomFacilities,
  getLiveRoomDetails,
} from '../services/roomFacilitiesService';

const DEFAULT_FACILITIES = mergeRoomFacilities([]);

export const useRoomFacilities = () => {
  const [facilities, setFacilities] = useState(DEFAULT_FACILITIES);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = subscribeToRoomFacilities(
      (merged) => {
        setFacilities(merged);
        setLoading(false);
      },
      () => {
        setFacilities(DEFAULT_FACILITIES);
        setLoading(false);
      }
    );
    return () => unsub();
  }, []);

  const getDetails = useCallback(
    (building, room) => getLiveRoomDetails(facilities, building, room),
    [facilities]
  );

  return { facilities, loading, getDetails };
};
