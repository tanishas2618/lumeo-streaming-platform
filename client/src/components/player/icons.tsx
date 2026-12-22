type P = { className?: string };
const base = { width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };

export const PlayIcon = ({ className }: P) => (<svg {...base} fill="currentColor" stroke="none" className={className}><path d="M8 5.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 8 5.5z" /></svg>);
export const PauseIcon = ({ className }: P) => (<svg {...base} fill="currentColor" stroke="none" className={className}><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>);
export const BackIcon = ({ className }: P) => (<svg {...base} className={className}><path d="M19 12H5M12 19l-7-7 7-7" /></svg>);
export const Rewind10Icon = ({ className }: P) => (<svg {...base} className={className}><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /><text x="8.2" y="15.5" fontSize="7" fontWeight="700" fill="currentColor" stroke="none">10</text></svg>);
export const Forward10Icon = ({ className }: P) => (<svg {...base} className={className}><path d="M21 12a9 9 0 1 1-3-6.7L21 8" /><path d="M21 3v5h-5" /><text x="8.2" y="15.5" fontSize="7" fontWeight="700" fill="currentColor" stroke="none">10</text></svg>);
export const VolumeIcon = ({ className }: P) => (<svg {...base} className={className}><path d="M11 5 6 9H2v6h4l5 4V5z" /><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" /></svg>);
export const MuteIcon = ({ className }: P) => (<svg {...base} className={className}><path d="M11 5 6 9H2v6h4l5 4V5z" /><path d="m22 9-6 6M16 9l6 6" /></svg>);
export const FullscreenIcon = ({ className }: P) => (<svg {...base} className={className}><path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3" /></svg>);
export const ExitFullscreenIcon = ({ className }: P) => (<svg {...base} className={className}><path d="M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3" /></svg>);
