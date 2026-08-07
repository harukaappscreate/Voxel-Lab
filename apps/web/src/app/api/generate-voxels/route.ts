import { NextResponse } from 'next/server';

function isBackground(color: string): boolean {
  if (!color) return true;
  const c = color.toLowerCase().trim();
  return c === '#ffffff' || c === '#fff' || c === 'white' || c === 'none' || c.includes('ffffff');
}

function rescaleGrid(inputGrid: string[][], targetSize: number): string[][] {
  if (!inputGrid || inputGrid.length === 0) {
    return Array.from({ length: targetSize }, () => Array(targetSize).fill('#ffffff'));
  }

  const srcH = inputGrid.length;
  const srcW = inputGrid[0]?.length || srcH;

  if (srcH === targetSize && srcW === targetSize) return inputGrid;

  const output: string[][] = Array.from({ length: targetSize }, () => Array(targetSize).fill('#ffffff'));

  for (let y = 0; y < targetSize; y++) {
    const srcY = Math.min(srcH - 1, Math.floor((y / targetSize) * srcH));
    for (let x = 0; x < targetSize; x++) {
      const srcX = Math.min(srcW - 1, Math.floor((x / targetSize) * srcW));
      output[y][x] = inputGrid[srcY]?.[srcX] || '#ffffff';
    }
  }

  return output;
}

// Bounding Box Height & Base Line Sub-pixel Auto-Alignment Engine
function normalizeViewGrids(
  front: string[][],
  side: string[][],
  size: number
): { normFront: string[][]; normSide: string[][] } {
  let fMinY = size, fMaxY = -1;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!isBackground(front[y]?.[x])) {
        if (y < fMinY) fMinY = y;
        if (y > fMaxY) fMaxY = y;
      }
    }
  }

  let sMinY = size, sMaxY = -1;
  for (let y = 0; y < size; y++) {
    for (let z = 0; z < size; z++) {
      if (!isBackground(side[y]?.[z])) {
        if (y < sMinY) sMinY = y;
        if (y > sMaxY) sMaxY = y;
      }
    }
  }

  if (fMaxY === -1 || sMaxY === -1) {
    return { normFront: front, normSide: side };
  }

  const fHeight = fMaxY - fMinY + 1;
  const sHeight = sMaxY - sMinY + 1;

  const normSide: string[][] = Array.from({ length: size }, () => Array(size).fill('#ffffff'));

  for (let y = 0; y < fHeight; y++) {
    const targetY = fMinY + y;
    const srcY = Math.min(sMaxY, Math.floor(sMinY + (y / fHeight) * sHeight));

    for (let z = 0; z < size; z++) {
      normSide[targetY][z] = side[srcY]?.[z] || '#ffffff';
    }
  }

  return { normFront: front, normSide };
}

// Quantize colors to crisp retro palette
function quantizeColor(hex: string): string {
  if (!hex || isBackground(hex)) return '#ffffff';
  const c = hex.replace('#', '');
  let r = parseInt(c.substring(0, 2), 16) || 0;
  let g = parseInt(c.substring(2, 4), 16) || 0;
  let b = parseInt(c.substring(4, 6), 16) || 0;

  r = Math.round(r / 32) * 32;
  g = Math.round(g / 32) * 32;
  b = Math.round(b / 32) * 32;

  r = Math.min(255, Math.max(0, r));
  g = Math.min(255, Math.max(0, g));
  b = Math.min(255, Math.max(0, b));

  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

export async function POST(request: Request) {
  try {
    const { front, side, top, rawGrids, gridSize: requestGridSize } = await request.json();

    if (!front || !side) {
      return NextResponse.json({ error: 'Missing required views' }, { status: 400 });
    }

    const size = requestGridSize || 64;

    const rawFrontGrid = rescaleGrid(rawGrids?.front || [], size);
    const rawSideGrid = rescaleGrid(rawGrids?.side || [], size);

    // Apply Bounding Box Height & Base Normalization
    const { normFront: frontGrid, normSide: sideGrid } = normalizeViewGrids(rawFrontGrid, rawSideGrid, size);

    // Compute Side View Z-depth range per horizontal Y slice
    const sideMinZ: number[] = Array(size).fill(size);
    const sideMaxZ: number[] = Array(size).fill(-1);

    for (let y = 0; y < size; y++) {
      for (let z = 0; z < size; z++) {
        if (!isBackground(sideGrid[y]?.[z])) {
          if (z < sideMinZ[y]) sideMinZ[y] = z;
          if (z > sideMaxZ[y]) sideMaxZ[y] = z;
        }
      }
    }

    const voxels: Array<{
      x: number;
      y: number;
      z: number;
      color: string;
      colors: { front: string; side: string; top: string };
    }> = [];

    // Auto-aligned 3D Volume Construction Engine
    for (let y = 0; y < size; y++) {
      const svgY = size - 1 - y;

      for (let x = 0; x < size; x++) {
        const rawFColor = frontGrid[svgY]?.[x];

        if (!isBackground(rawFColor)) {
          const fColor = quantizeColor(rawFColor);

          const minZ = sideMinZ[svgY] !== size ? sideMinZ[svgY] : Math.floor(size * 0.35);
          const maxZ = sideMaxZ[svgY] !== -1 ? sideMaxZ[svgY] : Math.floor(size * 0.65);

          for (let z = minZ; z <= maxZ; z++) {
            const rawSColor = sideGrid[svgY]?.[z];
            const sValid = !isBackground(rawSColor);

            if (sValid) {
              const sColor = quantizeColor(rawSColor);
              voxels.push({
                x,
                y,
                z,
                color: fColor,
                colors: {
                  front: fColor,
                  side: sColor,
                  top: fColor,
                },
              });
            }
          }
        }
      }
    }

    return NextResponse.json({
      voxels,
      gridSize: size,
      metadata: {
        algorithm: `Auto-Aligned 3D Volume Engine (${size}x${size}x${size})`,
        totalVoxels: voxels.length,
      },
    });
  } catch (error) {
    console.error('Voxel generation error:', error);
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message || 'Failed to process reconstruction' }, { status: 500 });
  }
}
