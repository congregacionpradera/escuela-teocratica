/* Progreso de los estudiantes · folleto "Seamos mejores lectores y maestros" (th)
 *
 * Cada parte de estudiante trabaja una lección que indica la Guía de actividades:
 *  - lectura de la Biblia y discursos: folleto "Seamos mejores lectores y maestros" ("th lección 11") → código 11
 *  - demostraciones: folleto "Ame a las personas: haga discípulos" ("lmd lección 7 punto 4") → código 107 (100 + lección) El consejero anota si el estudiante la logró
 * y un consejo breve. Con eso, cada estudiante tiene su historial y la próxima vez sabe qué trabajó.
 *
 * Calificación: excelente, bueno o regular. Si la última parte no fue excelente, en la siguiente
 * se le recuerda esa lección (solo la inmediatamente anterior).
 * progreso = { [semanaId]: { [casilla]: { leccion, resultado: "excelente" | "bueno" | "regular", nota } } }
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
  // Ame a las personas: haga discípulos (lmd)
  const LMD = { 1: "Interés sincero", 2: "Naturalidad", 3: "Bondad", 4: "Humildad", 5: "Tacto", 6: "Valor",
    7: "Constancia", 8: "Paciencia", 9: "Empatía", 10: "Sentido de compromiso", 11: "Sencillez", 12: "Franqueza" };
  const RESULTADO = { excelente: "Excelente", bueno: "Bueno", regular: "Regular" };
  // Anotaciones antiguas: "logrado" cuenta como excelente y "seguir" como regular
  const nivel = r => r === "logrado" ? "excelente" : r === "seguir" ? "regular" : (RESULTADO[r] ? r : "");
  const porRecordar = r => nivel(r) === "bueno" || nivel(r) === "regular";
  // Código de lección: 1-20 = th; 101-112 = lmd (100 + lección)
  const titulo = (n, punto) => n > 100 && LMD[n - 100] ? `lmd ${n - 100}${punto ? " punto " + punto : ""} · ${LMD[n - 100]}` : TH[n] ? `th ${n} · ${TH[n]}` : "";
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
          ayudante: a.a || null, leccion, resultado: nivel(pr.resultado), nota: pr.nota || "" });
      }
    }
    return L.sort((x, y) => x.fecha.localeCompare(y.fecha));
  }

  /* Recordatorio para una parte: la parte inmediatamente anterior, si quedó en bueno o regular.
     Si fue excelente (o aún no se calificó) no hay nada que recordar. */
  function recordatorio(historial, fecha) {
    const ant = historial.filter(h => h.fecha < fecha).pop();
    return ant && ant.leccion && porRecordar(ant.resultado) ? ant : null;
  }

  /* Las últimas lecciones que trabajó (dos por defecto), la más reciente primero, con cualquier calificación.
     Solo cuenta partes anteriores a `antesDe` que tengan lección. */
  function ultimas(historial, antesDe = "9999", n = 2) {
    return historial.filter(h => h.fecha < antesDe && h.leccion).slice(-n).reverse();
  }

  /* Resumen: lecciones excelentes, la próxima parte, qué recordarle y la última anotación con consejo */
  function resumen(historial, hoy = "9999") {
    const logradas = new Set(historial.filter(h => h.resultado === "excelente" && h.leccion).map(h => h.leccion));
    const proxima = historial.find(h => h.fecha > hoy && !h.resultado) || null;
    const ultimaConConsejo = [...historial].reverse().find(h => h.resultado || h.nota) || null;
    const ultimaCalificada = [...historial].reverse().find(h => h.resultado) || null;
    const recordar = ultimaCalificada && ultimaCalificada.leccion && porRecordar(ultimaCalificada.resultado) ? ultimaCalificada : null;
    // Ya presentadas (o calificadas): lo que está programado a futuro todavía no se ha trabajado
    const ultimasDos = ultimas(historial.filter(h => h.fecha <= hoy || h.resultado));
    const pendientes = [...new Set(historial.filter(h => porRecordar(h.resultado) && h.leccion && !logradas.has(h.leccion)).map(h => h.leccion))];
    return { logradas: [...logradas].sort((a, b) => a - b), total: 20, pendientes, recordar, ultimas: ultimasDos, ultimaConConsejo, proxima, partes: historial.length };
  }

  return { TH, LMD, RESULTADO, nivel, porRecordar, recordatorio, ultimas, titulo, esEstudiante, historialEstudiante, resumen };
});
