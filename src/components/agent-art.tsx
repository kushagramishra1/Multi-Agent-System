export function AgentArt({ step }: { step: number }) {
  return (
    <svg
      className="agent-art"
      aria-hidden="true"
      viewBox="0 0 124 110"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinejoin="round"
    >
      {step === 0 && (
        <g transform="translate(64 55)">
          {[16, 29, 41].map((r) => (
            <circle key={r} r={r} opacity={r === 41 ? 0.5 : 0.8} />
          ))}
          <circle r="47" strokeDasharray="1 5" opacity=".6" />
          <path d="M-47 0H47 M0 -47V47" strokeDasharray="3 4" opacity=".6" />
          <path
            d="M0 0L9 -40A41 41 0 0 1 38 -15Z"
            fill="currentColor"
            opacity=".2"
          />
          <path d="M0 0L42 -17" strokeWidth="2.5" />
          {[
            [0, 0],
            [23, -10],
            [-19, 22],
            [-24, -18],
            [32, 26],
          ].map(([x, y]) => (
            <circle
              key={x}
              cx={x}
              cy={y}
              r={x === 0 ? 5 : 3.7}
              fill="currentColor"
              stroke="white"
            />
          ))}
        </g>
      )}
      {step === 1 && (
        <g>
          <path
            d="M62 5v100 M21 33v43 M103 33v43"
            strokeDasharray="3 4"
            opacity=".55"
          />
          {[44, 24, 4].map((y, i) => (
            <g key={y} transform={`translate(0 ${y})`}>
              <path d="M21 28 62 8 103 28 62 49Z" fill="white" />
              <path
                d="M21 28 62 8 103 28 62 49Z"
                fill="currentColor"
                fillOpacity={0.42 - i * 0.14}
              />
              <path
                d="M21 28v5l41 21 41-21v-5L62 49Z"
                fill="currentColor"
                fillOpacity=".55"
              />
              <path d="M62 49v5" />
            </g>
          ))}
          <path
            d="m44 33 25-12m-15 17 25-12m-15 17 15-7"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </g>
      )}
      {step === 2 && (
        <g>
          <path
            d="m13 81 37 19 64-32 M16 66l58-30 M16 51l58-30"
            strokeDasharray="2 4"
            opacity=".55"
          />
          {[20, 37, 51].map((h, i) => (
            <g key={i} transform={`translate(${22 + i * 25} ${85 - i * 10})`}>
              <path
                d={`M0 0l13 7 13-7v-${h}L13 -${h + 7} 0 -${h}Z`}
                fill="#fff"
              />
              <path
                d={`M0 0l13 7v-${h}L0 -${h}Z`}
                fill="currentColor"
                fillOpacity=".3"
              />
              <path
                d={`M13 7l13-7v-${h}L13 -${h - 7}Z`}
                fill="currentColor"
                fillOpacity=".72"
              />
              <path
                d={`M0 -${h}l13 7 13-7-13-7Z`}
                fill="currentColor"
                fillOpacity=".12"
              />
            </g>
          ))}
          <path
            d="M21 45 56 12m-14 0h14v14"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </g>
      )}
      {step === 3 && (
        <g>
          <path
            d="M7 94C34 81 6 62 6 83s31 27 48-7"
            strokeDasharray="3 4"
            strokeLinecap="round"
          />
          <path d="M15 48 108 15 81 92 56 68 42 81 43 60Z" fill="white" />
          <path d="M15 48 108 15 43 60Z" fill="currentColor" fillOpacity=".2" />
          <path
            d="m43 60-1 21 14-13 52-53Z"
            fill="currentColor"
            fillOpacity=".75"
          />
          <path d="M50 63 108 15 81 92Z" fill="white" />
          <path
            d="M50 63 108 15 81 92Z"
            fill="currentColor"
            fillOpacity=".34"
          />
          <path
            d="M42 81 50 63M36 16v13m-6-7h12m53 63v12m-6-6h12"
            strokeWidth="2"
          />
        </g>
      )}
    </svg>
  );
}
