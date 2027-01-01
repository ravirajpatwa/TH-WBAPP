import React, { useEffect, useState } from 'react';
import { AlertCircle, BookOpen, RefreshCw } from 'lucide-react';
import type { PublicCatalogueContext } from '../types';
import { fetchPublicCatalogueContext } from '../services/catalogueService';
import { ItemCatalogueGallery } from './ItemCatalogueGallery';

interface PublicItemCatalogueViewProps {
  token: string;
}

export const PublicItemCatalogueView: React.FC<PublicItemCatalogueViewProps> = ({ token }) => {
  const [context, setContext] = useState<PublicCatalogueContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadCatalogue = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchPublicCatalogueContext(token);
      setContext(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'This design catalogue link is invalid or has expired.'
      );
      setContext(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCatalogue();
  }, [token]);

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#141923]">
      {/* Sticky Frosted Editorial Header */}
      <header className="sticky top-0 z-30 border-b border-[#141923]/8 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#141923] font-serif text-sm font-bold text-white">
              TH
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#B81D38]">
                Thakur Handloom
              </p>
              <h1 className="truncate font-serif text-base font-semibold text-[#141923] sm:text-lg">
                {context?.label || 'Visual Design Catalogue'}
              </h1>
            </div>
          </div>

          <div className="hidden items-center gap-2 text-xs text-[#596273] sm:flex">
            <BookOpen className="h-4 w-4 text-[#B81D38]" />
            <span>View-Only Design Lookbook</span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {error ? (
          <div className="mx-auto max-w-lg rounded-2xl border border-[#141923]/10 bg-white p-8 text-center shadow-sm">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#B81D38]/10 text-[#B81D38]">
              <AlertCircle className="h-6 w-6" />
            </div>
            <h2 className="mt-4 font-serif text-xl font-semibold text-[#141923]">
              Catalogue Link Unavailable
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#596273]">{error}</p>
            <button
              type="button"
              onClick={loadCatalogue}
              className="mt-5 inline-flex items-center gap-2 rounded-lg border border-[#141923]/15 bg-white px-4 py-2 text-xs font-semibold text-[#141923] hover:bg-[#F7F8FA]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            {context?.noteForVisitors && (
              <div className="rounded-xl border border-[#141923]/8 bg-white px-5 py-4">
                <p className="text-sm leading-relaxed text-[#141923]">
                  {context.noteForVisitors}
                </p>
              </div>
            )}

            <ItemCatalogueGallery
              items={context?.items || []}
              loading={loading}
              mode="public"
            />
          </div>
        )}
      </main>

      <footer className="mt-12 border-t border-[#141923]/8 bg-white/60 py-6 text-center text-xs text-[#596273]">
        Thakur Handloom · Official Textile Design Catalogue
      </footer>
    </div>
  );
};
