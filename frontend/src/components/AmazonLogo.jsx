import Link from 'next/link';

export default function AmazonLogo({ width = 103, height = 31 }) {
  return (
    <Link href="/" aria-label="Amazon Home" style={{ display: 'inline-block' }}>
      <svg
        width={width}
        height={height}
        viewBox="0 0 103 31"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        style={{ display: 'block' }}
      >
        {/* Amazon Text */}
        <text
          x="2"
          y="20"
          fontFamily="'Amazon Ember', -apple-system, BlinkMacSystemFont, Arial, sans-serif"
          fontWeight="bold"
          fontSize="22"
          fill="#111111"
          letterSpacing="-0.5px"
        >
          amazon
        </text>
        {/* Domain tag */}
        <text
          x="78"
          y="15"
          fontFamily="'Amazon Ember', -apple-system, BlinkMacSystemFont, Arial, sans-serif"
          fontWeight="bold"
          fontSize="10"
          fill="#555555"
        >
          .com
        </text>
        {/* Iconic Amazon Curved Smile Arrow */}
        <path
          d="M 12 25 Q 46 32 76 22"
          stroke="#FF9900"
          strokeWidth="2.5"
          strokeLinecap="round"
          fill="transparent"
        />
        {/* Arrow Tip */}
        <path
          d="M 72 20 L 78 22 L 75 25"
          fill="#FF9900"
          stroke="#FF9900"
          strokeWidth="1"
          strokeLinejoin="round"
        />
      </svg>
    </Link>
  );
}
