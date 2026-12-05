import React, { useCallback, useRef } from 'react';
import { convertFileSrc } from '@tauri-apps/api/core';
import { NovelaidMarkdown } from 'novelaid-markdown';
import { DocumentViewProps } from '../../types/viewPlugin';
import { useDocument } from '../../contexts/DocumentContext';
import { useTheme } from '../../contexts/ThemeContext';
import { FileText } from 'lucide-react';
import './MarkdownPreview.css';

export const MarkdownPreview: React.FC<DocumentViewProps> = ({ content, path }) => {
  const { openDocument } = useDocument();
  const { effectiveTheme } = useTheme();
  const openDocumentRef = useRef(openDocument);
  openDocumentRef.current = openDocument;

  // ローカル画像パスを Tauri の asset:// URL へ解決する
  const resolveImageSrc = useCallback(
    (src: string, currentFilePath?: string) => {
      if (
        !src ||
        src.startsWith('http://') ||
        src.startsWith('https://') ||
        src.startsWith('data:') ||
        src.startsWith('asset:')
      ) {
        return src;
      }

      let decodedSrc = src;
      try {
        decodedSrc = decodeURIComponent(src);
      } catch {
        // デコード失敗時はそのまま
      }

      const isAbsolute = decodedSrc.startsWith('/') || /^[a-zA-Z]:/.test(decodedSrc);
      let fullPath = decodedSrc;

      if (!isAbsolute && currentFilePath) {
        const dir = currentFilePath.replace(/[\\/][^\\/]+$/, '');
        const separator = currentFilePath.includes('\\') ? '\\' : '/';
        fullPath = `${dir}${separator}${decodedSrc}`.replace(/[\\/]+/g, separator);
      }

      return convertFileSrc(fullPath);
    },
    []
  );

  // Markdown内リンククリック時のハンドラ
  const handleLinkClick = useCallback(
    async (url: string) => {
      if (url.startsWith('http://') || url.startsWith('https://')) {
        window.open(url, '_blank');
      } else if (path) {
        let decodedUrl = url;
        try {
          decodedUrl = decodeURIComponent(url);
        } catch (e) {
          // デコード失敗時はそのまま
        }

        const isAbsolute = decodedUrl.startsWith('/') || /^[a-zA-Z]:/.test(decodedUrl);
        let resolvedPath = decodedUrl;

        if (!isAbsolute) {
          // 相対パスの解決
          const dir = path.replace(/[\\/][^\\/]+$/, '');
          const separator = path.includes('\\') ? '\\' : '/';
          resolvedPath = `${dir}${separator}${decodedUrl}`.replace(/[\\/]+/g, separator);
        }

        try {
          await openDocumentRef.current(resolvedPath);
        } catch (err) {
          console.error('Failed to open linked document:', err);
        }
      }
    },
    [path]
  );

  return (
    <div className="markdown-preview-wrapper">
      <div className="markdown-preview-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <FileText size={14} />
          <span>Markdown 拡張プレビュー (novelaid-markdown)</span>
        </div>
      </div>
      <div className="markdown-preview-scroll-container">
        <div className="markdown-body">
          <NovelaidMarkdown
            content={content || '*内容がありません*'}
            filePath={path}
            theme={effectiveTheme}
            resolveImageSrc={resolveImageSrc}
            className="novelaid-markdown-root"
            onLinkClick={handleLinkClick}
          />
        </div>
      </div>
    </div>
  );
};
