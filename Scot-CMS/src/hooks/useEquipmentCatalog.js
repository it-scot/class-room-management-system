// src/hooks/useEquipmentCatalog.js
// Real-time subscription hook for the admin-managed equipment catalog.

import { useEffect, useState } from 'react';
import {
  getCachedEquipmentCatalog,
  subscribeToEquipmentCatalog,
} from '../services/equipmentCatalogService';

export const useEquipmentCatalog = () => {
  const [items, setItems] = useState(() => getCachedEquipmentCatalog());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = subscribeToEquipmentCatalog(
      (catalog) => {
        setItems(catalog);
        setLoading(false);
      },
      () => {
        setItems(getCachedEquipmentCatalog());
        setLoading(false);
      }
    );
    return () => unsub();
  }, []);

  return { items, loading };
};
