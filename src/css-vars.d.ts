import "react";

// Lets a style object carry custom properties without a cast: style={{ "--i": 3 }}
declare module "react" {
  interface CSSProperties {
    [name: `--${string}`]: string | number | undefined;
  }
}
