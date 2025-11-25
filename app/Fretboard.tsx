import React, { useCallback, useMemo, useRef, useState } from "react";

// Configuration Constants
const BOARD_WIDTH = 280;
const FRET_HEIGHT = 50;
const NUM_FRETS = 7;
const NUM_STRINGS = 6;
const STRING_SPACING = BOARD_WIDTH / (NUM_STRINGS + 1);
const FRETBOARD_HEIGHT = FRET_HEIGHT * (NUM_FRETS + 1);
const STRING_NAMES = ["E (6)", "A (5)", "D (4)", "G (3)", "B (2)", "E (1)"];
const STRING_X_CENTERS = Array.from({ length: NUM_STRINGS }, (_, i) => {
  return (i + 1) * STRING_SPACING;
});

const getNearestStringIndex = (x: number): number | null => {
  let nearestIndex = 0;
  let minDistance = Infinity;
  for (const [index, center] of STRING_X_CENTERS.entries()) {
    const distance = Math.abs(x - center);
    if (distance < minDistance) {
      minDistance = distance;
      nearestIndex = index;
    }
  }
  if (minDistance > STRING_SPACING / 2) return null;
  return nearestIndex;
};

const getFretIndex = (y: number): number => {
  const clampedY = Math.max(0, Math.min(y, FRETBOARD_HEIGHT - 1));
  return Math.floor(clampedY / FRET_HEIGHT);
};

const initialState = {
  fingers: [] as { string: number; fret: number; id: number }[],
  barre: null as null | {
    fret: number;
    startString: number;
    endString: number;
    isTemp: boolean;
  },
  fingerOrder: [] as number[],
  mutedStrings: new Array(NUM_STRINGS).fill(false),
};

const getFretDisplayValue = (fretIndex: number): string => {
  if (fretIndex === 0) return "0";
  return `${fretIndex}`;
};

const FretboardChordGenerator = () => {
  const [chordState, setChordState] = useState(initialState);
  const dragStartRef = useRef<{
    x: number;
    y: number;
    startString: number | null;
    hasCrossedString: boolean;
  } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const currentChord = useMemo(() => {
    const { fingers, barre, mutedStrings } = chordState;
    const fingerPositionsMap = new Map();
    for (const f of fingers) {
      fingerPositionsMap.set(f.string, f.fret);
    }

    if (barre && !barre.isTemp) {
      const { fret, startString, endString } = barre;
      for (let i = startString; i <= endString; i++) {
        fingerPositionsMap.set(i, fret);
      }
    }

    const stringDescriptions = STRING_NAMES.map((name, index) => {
      if (mutedStrings[index]) {
        return `${name}: X`; // Muted string
      }
      if (fingerPositionsMap.has(index)) {
        return `${name}: ${getFretDisplayValue(fingerPositionsMap.get(index))}`;
      }
      // If no finger and not muted, it's an open string (fret 0)
      return `${name}: 0`;
    }).join(" | ");

    if (stringDescriptions.length === 0) {
      return "Tap to place a finger or drag to create a barre.";
    }
    return stringDescriptions;
  }, [chordState]);

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
    const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
    dragStartRef.current = {
      x,
      y,
      startString: getNearestStringIndex(x),
      hasCrossedString: false,
    };
    setIsDragging(true);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dragStartRef.current || !isDragging) return;
    const currentX = e.clientX - e.currentTarget.getBoundingClientRect().left;
    const startY = dragStartRef.current.y;
    const currentString = getNearestStringIndex(currentX);

    // Check if we've crossed to a different string
    if (
      currentString !== null &&
      dragStartRef.current.startString !== null &&
      currentString !== dragStartRef.current.startString
    ) {
      dragStartRef.current.hasCrossedString = true;
    }

    // Only activate drag if we've crossed strings
    if (!dragStartRef.current.hasCrossedString) return;

    const startFret = getFretIndex(startY);
    const startString = dragStartRef.current.startString;
    const endString = currentString;

    if (startFret === 0) return; // Barre cannot be on the nut

    if (startString !== null && endString !== null && startFret > 0) {
      setChordState((prev) => ({
        ...prev,
        barre: {
          fret: startFret,
          startString: Math.min(startString, endString),
          endString: Math.max(startString, endString),
          isTemp: true,
        },
      }));
    }
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const startY = dragStartRef.current.y;
    const startX = dragStartRef.current.x;
    const hasCrossedString = dragStartRef.current.hasCrossedString;

    dragStartRef.current = null;
    setIsDragging(false);

    const isTap = !hasCrossedString;

    if (isTap) {
      const fretIndex = getFretIndex(startY);
      const stringIndex = getNearestStringIndex(startX);

      if (stringIndex === null) return;

      setChordState((prev) => {
        const { fingers, fingerOrder, barre } = prev;

        // Check if this string already has a finger
        const existingIndex = fingers.findIndex(
          (f) => f.string === stringIndex
        );

        // If string already occupied, toggle it off
        if (existingIndex !== -1) {
          const newFingers = [...fingers];
          const removedFingerId = fingers[existingIndex].id;
          newFingers.splice(existingIndex, 1);
          const newFingerOrder = fingerOrder.filter(
            (id) => id !== removedFingerId
          );
          return { ...prev, fingers: newFingers, fingerOrder: newFingerOrder };
        }

        // Check if there's a barre on this fret for this string
        if (barre && !barre.isTemp) {
          if (
            stringIndex >= barre.startString &&
            stringIndex <= barre.endString &&
            fretIndex === barre.fret
          ) {
            // Can't place finger on barre - skip
            return prev;
          }
        }

        // Add new finger
        const newId = fingerOrder.length > 0 ? Math.max(...fingerOrder) + 1 : 1;
        const newFingers = [
          ...fingers,
          { string: stringIndex, fret: fretIndex, id: newId },
        ];
        const newFingerOrder = [...fingerOrder, newId];
        return { ...prev, fingers: newFingers, fingerOrder: newFingerOrder };
      });
    } else {
      const finalBarre = chordState.barre;
      if (
        finalBarre &&
        finalBarre.fret > 0 &&
        finalBarre.startString !== finalBarre.endString
      ) {
        // Remove all fingers that would be covered by this barre
        const checkFingerCovered = (f: {
          string: number;
          fret: number;
          id: number;
        }): boolean => {
          return (
            f.fret === finalBarre.fret &&
            f.string >= finalBarre.startString &&
            f.string <= finalBarre.endString
          );
        };

        const filterByFingers = (
          id: number,
          fingers: { string: number; fret: number; id: number }[]
        ): boolean => {
          return fingers.some((f) => f.id === id);
        };

        setChordState((prev) => {
          const newFingers = prev.fingers.filter((f) => !checkFingerCovered(f));
          const newFingerOrder = prev.fingerOrder.filter((id) =>
            filterByFingers(id, newFingers)
          );
          return {
            ...prev,
            fingers: newFingers,
            barre: { ...finalBarre, isTemp: false },
            fingerOrder: newFingerOrder,
          };
        });
      } else {
        setChordState((prev) => ({ ...prev, barre: null }));
      }
    }
  };

  const clearBarre = () => {
    setChordState((prev) => ({ ...prev, barre: null }));
  };

  const toggleMuteString = useCallback((stringIndex: number) => {
    setChordState((prev) => {
      const newMutedStrings = [...prev.mutedStrings];
      newMutedStrings[stringIndex] = !newMutedStrings[stringIndex];
      return { ...prev, mutedStrings: newMutedStrings };
    });
  }, []);

  const renderStringStateControls = () => {
    return (
      <div
        style={{
          position: "absolute",
          top: "-55px",
          left: 0,
          width: "100%",
          display: "flex",
          justifyContent: "space-around",
          pointerEvents: "none",
          zIndex: 50,
        }}
      >
        {STRING_X_CENTERS.map((xPos, index) => {
          const muted = chordState.mutedStrings[index];
          const label = muted ? "X" : "O";

          return (
            <button
              key={`string-state-${index}`}
              type="button"
              onClick={() => toggleMuteString(index)}
              style={{
                pointerEvents: "auto",
                position: "absolute",
                left: `${xPos}px`,
                transform: "translateX(-50%)",
                width: "26px",
                height: "26px",
                borderRadius: "50%",
                background: "white",
                border: "2px solid black",
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                fontSize: "18px",
                fontWeight: "bold",
                cursor: "pointer",
                userSelect: "none",
              }}
            >
              {label}
            </button>
          );
        })}
      </div>
    );
  };

  const renderFrets = () => {
    const frets = [];
    for (let i = 0; i <= NUM_FRETS; i++) {
      const yPos = FRET_HEIGHT * i;
      const isNut = i === 0;
      frets.push(
        <div
          key={`fret-${i}`}
          style={{
            position: "absolute",
            top: `${yPos}px`,
            backgroundColor: isNut ? "#E8D7B8" : "#C9B89A",
            height: isNut ? "12px" : "3px",
            width: "100%",
            zIndex: 10,
            boxShadow: isNut ? "0 2px 4px rgba(0,0,0,0.3)" : "none",
          }}
        />
      );
    }
    return frets;
  };

  const renderStrings = () => {
    const strings = [];
    for (let i = 0; i < NUM_STRINGS; i++) {
      const xPos = STRING_X_CENTERS[i];
      const stringThickness = 4 - i * 0.4;
      strings.push(
        <div
          key={`string-${i}`}
          style={{
            position: "absolute",
            left: `${xPos}px`,
            top: 0,
            bottom: 0,
            width: `${stringThickness}px`,
            backgroundColor: "#3D3D3D",
            zIndex: 11,
            transform: "translateX(-50%)",
            boxShadow: "0 1px 2px rgba(0,0,0,0.5)",
          }}
        />
      );
    }
    return strings;
  };

  const renderFingersAndBarre = () => {
    const elements = [];
    const { fingers, barre, fingerOrder } = chordState;

    if (barre) {
      const { fret, startString, endString } = barre;
      const startX = STRING_X_CENTERS[startString] - STRING_SPACING / 2;
      const endX = STRING_X_CENTERS[endString] + STRING_SPACING / 2;
      const width = endX - startX;
      const height = FRET_HEIGHT * 0.7;
      const topY = FRET_HEIGHT * fret + FRET_HEIGHT * 0.15; // Adjusted Y to center it visually on the fret
      elements.push(
        <button
          key="barre"
          type="button"
          onClick={clearBarre}
          title="Click to remove barre"
          style={{
            position: "absolute",
            left: `${startX}px`,
            top: `${topY}px`,
            width: `${width}px`,
            height: `${height}px`,
            backgroundColor: "#34C759",
            borderRadius: "10px",
            zIndex: 14,
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            fontSize: "14px",
            fontWeight: "600",
            color: "#FFF",
            cursor: "pointer",
            boxShadow: "0 2px 8px rgba(0, 128, 0, 0.4)",
            border: "none",
            padding: 0,
          }}
        >
          {fret}
        </button>
      );
    }

    // Create a map of string to finger order
    const fingerIndexMap = new Map();
    for (const f of fingers) {
      const orderIndex = fingerOrder.indexOf(f.id);
      fingerIndexMap.set(f.string, orderIndex >= 0 ? orderIndex + 1 : "?");
    }

    for (const f of fingers) {
      const xPos = STRING_X_CENTERS[f.string];
      const yPos = FRET_HEIGHT * f.fret + FRET_HEIGHT / 2;
      elements.push(
        <div
          key={`finger-${f.string}-${f.fret}`}
          style={{
            position: "absolute",
            left: `${xPos}px`,
            top: `${yPos}px`,
            width: "38px",
            height: "38px",
            borderRadius: "50%",
            backgroundColor: "#007AFF", // Blue for finger (Blau für Finger)
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            zIndex: 20,
            transform: "translate(-50%, -50%)",
            fontSize: "14px",
            fontWeight: "600",
            color: "#FFF",
            boxShadow: "0 2px 8px rgba(0, 122, 255, 0.4)", // Blue shadow (Blauer Schatten)
          }}
        >
          {fingerIndexMap.get(f.string)}
        </div>
      );
    }
    return elements;
  };

  const renderFretNumbers = () => {
    const numbers = [];
    for (let i = 1; i <= NUM_FRETS; i++) {
      const yPos = FRET_HEIGHT * i + FRET_HEIGHT / 2;
      numbers.push(
        <div
          key={`fret-num-${i}`}
          style={{
            position: "absolute",
            right: "0px",
            top: `${yPos}px`,
            color: "#999",
            fontWeight: "500",
            fontSize: "13px",
            transform: "translateY(-50%)",
          }}
        >
          {i}
        </div>
      );
    }
    return numbers;
  };

  const renderNeckStart = () => {
    return (
      <div
        style={{
          width: `${BOARD_WIDTH}px`,
          height: "50px",
          backgroundColor: "#F5F5F5",
          borderRadius: "12px 12px 0 0",
          marginBottom: "1px",
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "center",
          paddingBottom: "10px",
          borderBottom: "2px solid #D4C4A8",
          gap: "0px",
        }}
      >
        {new Array(6)
          .fill(0)
          .map(() => Math.random().toString(36).substring(2, 11))
          .map((key) => (
            <div
              key={key}
              style={{
                width: "18px",
                height: "24px",
                backgroundColor: "#E8D7B8",
                borderRadius: "6px",
                border: "2px solid #999",
                boxShadow: "0 2px 4px rgba(0,0,0,0.2)",
              }}
            />
          ))}
      </div>
    );
  };

  const renderBridge = () => {
    return (
      <div
        style={{
          width: `${BOARD_WIDTH}px`,
          height: "40px",
          backgroundColor: "#F5F5F5",
          borderRadius: "0 0 12px 12px",
          marginTop: "1px",
          display: "flex",
          justifyContent: "space-around",
          alignItems: "center",
          padding: "8px 0",
          borderTop: "2px solid #D4C4A8",
          gap: "0px",
        }}
      >
        {new Array(6)
          .fill(0)
          .map(() => Math.random().toString(36).substring(2, 11))
          .map((key) => (
            <div
              key={key}
              style={{
                width: "16px",
                height: "20px",
                backgroundColor: "#E8D7B8",
                borderRadius: "50%",
                border: "2px solid #999",
                boxShadow: "0 2px 4px rgba(0,0,0,0.2)",
              }}
            />
          ))}
      </div>
    );
  };

  return (
    <div
      style={{
        flex: 1,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        padding: "20px 16px",
        backgroundColor: "#FFF",
        minHeight: "100vh",
        fontFamily:
          '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        gap: "24px",
      }}
    >
      <div style={{ textAlign: "center" }}>
        <h1
          style={{
            fontSize: "28px",
            fontWeight: "700",
            marginBottom: "4px",
            color: "#000",
            letterSpacing: "-1px",
          }}
        >
          Guitar Chord
        </h1>
        <p
          style={{
            fontSize: "14px",
            color: "#999",
            fontWeight: "400",
            margin: 0,
          }}
        >
          Builder
        </p>
      </div>

      <div
        style={{
          display: "flex",
          flexDirection: "row",
          alignItems: "flex-start",
          gap: "12px",
          justifyContent: "center",
        }}
      >
        {/* Fret Numbers (Bundnummern) */}
        <div
          style={{
            width: "24px",
            height: `${FRETBOARD_HEIGHT + 90}px`,
            paddingRight: "6px",
            position: "relative",
            paddingTop: "30px",
          }}
        >
          {renderFretNumbers()}
        </div>

        {/* Guitar Body (Gitarrenkörper) */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "0px",
            borderRadius: "12px",
            overflow: "hidden",
            backgroundColor: "#FFF",
            border: "1px solid #E5E5EA",
          }}
        >
          {/* Neck Start (Halsanfang) */}
          {renderNeckStart()}

          {/* Fretboard (Griffbrett) - Interactive canvas-like surface */}
          <div
            role="none"
            data-interactive="true"
            style={{
              width: `${BOARD_WIDTH}px`,
              height: `${FRETBOARD_HEIGHT}px`,
              position: "relative",
              overflow: "hidden",
              backgroundColor: "#8B6F47",
              backgroundImage:
                "linear-gradient(90deg, #5D4836 0%, #6D5845 20%, #7D6855 50%, #6D5845 80%, #5D4836 100%)",
              cursor: "crosshair",
              boxShadow: "inset 0 0 10px rgba(0,0,0,0.3)",
            }}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
          >
            {renderStringStateControls()}{" "}
            {/* New: Mute controls (Neu: Stummschaltungs-Steuerung) */}
            {renderFrets()}
            {renderStrings()}
            {renderFingersAndBarre()}
          </div>

          {/* Bridge (Steg) */}
          {renderBridge()}
        </div>
      </div>

      {/* Chord Output (Akkord-Ausgabe) */}
      <div
        style={{
          marginTop: "24px",
          padding: "16px",
          width: `${BOARD_WIDTH + 24}px`,
          backgroundColor: "#F5F5F7",
          borderRadius: "12px",
          boxShadow: "0 4px 12px rgba(0,0,0,0.05)",
        }}
      >
        <div
          style={{
            fontSize: "10px",
            fontWeight: "600",
            marginBottom: "8px",
            color: "#999",
            textTransform: "uppercase",
            letterSpacing: "0.5px",
          }}
        >
          Current Chord (Aktueller Akkord)
        </div>
        <div
          style={{
            fontSize: "14px",
            fontWeight: "500",
            color: "#000",
            textAlign: "center",
            fontFamily: "monospace",
            marginBottom: "8px",
            wordBreak: "break-word",
          }}
        >
          {currentChord}
        </div>
        <div
          style={{
            fontSize: "11px",
            color: "#999",
            textAlign: "center",
            borderTopWidth: "1px",
            borderTopStyle: "solid",
            borderTopColor: "#E5E5EA",
            paddingTop: "8px",
          }}
        >
          Tap to add fingers. Drag to create barre.
          <br />
          Click mute buttons above strings.
        </div>
      </div>
    </div>
  );
};

export default FretboardChordGenerator;
