import React, { useCallback, useEffect, useState } from 'react';
import { BookOpen, RefreshCw } from 'lucide-react';
import { subscribeDbTopic } from '../services/dbClient';
import {
  fetchAuthenticatedCatalogueItems,
  type StaffCatalogueItem,
} from '../services/catalogueService';
import { ItemCatalogueGallery } from './ItemCatalogueGallery';

export const ClientItemCatalogueView: React.FC = () => {
  const [items, setItems] = useState<StaffCatalogueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadItems = useCallback(async () => {
    setError(null);
    try {
      const list = await fetchAuthenticatedCatalogueItems({ includeHiddenForStaff: false });
      setItems(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load the design catalogue.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsub = subscribeDbTopic(
      ['catalogue', 'items'],
      () => fetchAuthenticatedCatalogueItems({ includeHiddenForStaff: false }),
      (list) => {
        setItems(list);
        setError(null);
        setLoading(false);
      },
      (err) => {
        setError(err.message || 'Unable to load the design catalogue.');
        setLoading(false);
      }
    );
    return () => unsub();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#141923]/8 pb-5">
        <div>
          <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#B81D38]">
            <BookOpen className="h-3.5 w-3.5" />
            Thakur Handloom Lookbook
          </p>
          <h1 className="mt-1 font-serif text-2xl font-semibold text-[#141923] sm:text-3xl">
            Item Design Catalogue
          </h1>
          <p className="mt-1 text-xs text-[#596273]">
            Browse handloom designs, filter by group or fabric, and click any photo to inspect weave details and captions.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setLoading(true);
            loadItems();
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#141923]/12 bg-white px-3 py-2 text-xs font-semibold text-[#141923] hover:bg-[#F7F8FA]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-[#B81D38]/25 bg-[#B81D38]/5 px-4 py-3 text-xs font-medium text-[#B81D38]">
          {error}
        </div>
      )}

      <ItemCatalogueGallery items={items} loading={loading} mode="client" />
    </div>
  );
};
