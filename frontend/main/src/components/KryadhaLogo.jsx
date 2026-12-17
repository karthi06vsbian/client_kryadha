export default function KryadhaLogo({ size = 36, rounded = '0.65rem' }) {
  return (
    <img
      src={import.meta.env.BASE_URL + "logo-square.jpg"}
      alt="KRYADHA R&D LABS Logo"
      width={typeof size === 'number' ? size : undefined}
      height={typeof size === 'number' ? size : undefined}
      loading="eager"
      decoding="async"
      style={{
        width: size,
        height: size,
        objectFit: 'cover',
        borderRadius: rounded,
        display: 'block',
      }}
    />
  );
}
