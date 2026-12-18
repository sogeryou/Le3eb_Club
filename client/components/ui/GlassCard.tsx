import React from 'react';

export const GlassCard = ({
  children,
  className = '',
  ...props
}: {
  children: React.ReactNode;
  className?: string;
  [key: string]: unknown;
}) => (
  <div className={`bg-surface-1 backdrop-blur-xl border border-line rounded-2xl overflow-hidden ${className}`} {...props}>
    {children}
  </div>
);
