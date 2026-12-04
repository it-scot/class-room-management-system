// src/hooks/useRoomFacilities.js
// Real-time subscription hook for admin-managed classroom equipment tags & capacity specs.

import { useEffect, useState, useCallback } from 'react';
import {
  getCachedRoomFacilities,
  subscribeToRoomFacilities,
  getLiveRoomDetails,
} from '../services/roomFacilitiesService';

export const useRoomFacilities = () => {
  const [facilities, setFacilities] = useState(() => getCachedRoomFacilities());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = subscribeToRoomFacilities(
      (merged) => {
        setFacilities(merged);
        setLoading(false);
      },
      () => {
        setFacilities(getCachedRoomFacilities());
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
