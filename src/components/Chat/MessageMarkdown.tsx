import React from 'react';
import { NovelaidMarkdown } from 'novelaid-markdown';
import { useTheme } from '../../contexts/ThemeContext';
import './MessageMarkdown.css';

interface MessageMarkdownProps {
  content: string;
  className?: string;
  isStreaming?: boolean;
}

export const MessageMarkdown: React.FC<MessageMarkdownProps> = ({
  content,
  className = '',
  isStreaming = false,
}) => {
  const { effectiveTheme } = useTheme();

  return (
    <div className={`message-markdown-wrapper ${className}`}>
      <NovelaidMarkdown
        content={content}
        theme={effectiveTheme}
        isStreaming={isStreaming}
        className="message-markdown-body"
      />
    </div>
  );
};
