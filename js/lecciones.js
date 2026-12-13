/* Progreso de los estudiantes · folleto "Seamos mejores lectores y maestros" (th)
 *
 * Cada parte de estudiante (lectura de la Biblia, demostraciones y discursos) trabaja una lección del folleto,
 * que la Guía de actividades indica ("th lección 11"). El consejero anota si el estudiante la logró
 * y un consejo breve. Con eso, cada estudiante tiene su historial y la próxima vez sabe qué trabajó.
 *
 * progreso = { [semanaId]: { [casilla]: { leccion, resultado: "logrado" | "seguir", nota } } }
 * Funciona en el navegador (window.Lecciones) y en Node (pruebas).
 */
(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) module.exports = fabrica();
  else raiz.Lecciones = fabrica();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const TH = {
    1: "Hacer una buena introducción", 2: "Hablar con naturalidad", 3: "Hacer preguntas", 4: "Introducir bien los textos bíblicos",
    5: "Leer con exactitud", 6: "Explicar bien los textos bíblicos", 7: "Usar información exacta y convincente", 8: "Enseñar con ejemplos",
    9: "Usar bien las ayudas visuales", 10: "Modular la voz", 11: "Hablar con entusiasmo", 12: "Mostrar amabilidad y empatía",
    13: "Resaltar el valor práctico", 14: "Destacar los puntos principales", 15: "Hablar con convicción", 16: "Ser edificante y positivo",
    17: "Hablar con sencillez", 18: "Presentar información instructiva", 19: "Llegar al corazón", 20: "Hacer una buena conclusión"
  };
  const RESULTADO = { logrado: "La logró", seguir: "Seguir trabajándola" };
  const titulo = n => TH[n] ? `th ${n} · ${TH[n]}` : "";
  const esEstudiante = cap => cap === "lectura" || cap === "discurso" || cap === "demo";

  /* Lista ordenada de las partes de estudiante que ha tenido una persona (como estudiante, no como ayudante).
     casillasDe(w) es Motor.casillas con los ajustes ya aplicados. */
  function historialEstudiante(id, semanas, asignaciones, progreso, casillasDe, hasta = "9999") {
    const L = [];
    for (const w of semanas) {
      if (w.fecha > hasta) continue;
      const A = (asignaciones || {})[w.id] || {};
      for (const c of casillasDe(w)) {
        if (!esEstudiante(c.cap)) continue;
        const a = A[c.k]; if (!a || a.p !== id) continue;
        const pr = ((progreso || {})[w.id] || {})[c.k] || {};
        const leccion = pr.leccion || (c.parte && c.parte.leccion) || null;
        L.push({ semana: w.id, fecha: w.fecha, titulo: w.titulo, casilla: c.k, parte: c.parte, sala: c.sala === "B" ? "B" : "A",
          ayudante: a.a || null, leccion, resultado: pr.resultado || "", nota: pr.nota || "" });
      }
    }
    return L.sort((x, y) => x.fecha.localeCompare(y.fecha));
  }

  /* Resumen: lecciones logradas, la que está trabajando y la última anotación con consejo */
  function resumen(historial, hoy = "9999") {
    const logradas = new Set(historial.filter(h => h.resultado === "logrado" && h.leccion).map(h => h.leccion));
    // Lo anotado por el consejero cuenta siempre; la próxima parte es la primera futura que aún no tiene anotación
    const proxima = historial.find(h => h.fecha > hoy && !h.resultado) || null;
    const ultimaConConsejo = [...historial].reverse().find(h => h.resultado || h.nota) || null;
    const pendientes = [...new Set(historial.filter(h => h.resultado === "seguir" && h.leccion && !logradas.has(h.leccion)).map(h => h.leccion))];
    return { logradas: [...logradas].sort((a, b) => a - b), total: 20, pendientes, ultimaConConsejo, proxima, partes: historial.length };
  }

  return { TH, RESULTADO, titulo, esEstudiante, historialEstudiante, resumen };
});
