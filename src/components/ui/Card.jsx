import React from 'react';

export default function Card({ children, style, onClick }) {
  return (
    <div
      className="card"
      style={{ ...(onClick ? { cursor: 'pointer' } : {}), ...style }}
      onClick={onClick}
    >
      {children}
    </div>
  );
}
