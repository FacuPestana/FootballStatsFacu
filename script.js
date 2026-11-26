// URL de la base de datos de Football Stats.
const FIREBASE_URL =
  "https://medidor-de-fuerza-2026-default-rtdb.firebaseio.com/medidor.json";

// Intervalo de consulta de la página.
const INTERVALO = 500;

// Escala visual de la barra, en kg.
// Solo afecta el ancho de la barra, no la lectura.
const ESCALA_BARRA = 20;

let ultimoNumeroProcesado = -1;
let historial = [];
let primeraLectura = true;
let consultaEnCurso = false;
let temporizadorColorValor;
let ultimoValorEnVivo = 0;

const elemento = (id) => document.getElementById(id);

// Gráfico en vivo: utiliza la lectura instantánea del sensor,
// no el pico, para que se vea cómo sube y baja cada impacto.
const puntosGrafico = [];
const etiquetasGrafico = [];
const MAX_PUNTOS_GRAFICO = 120;
const inicioGrafico = Date.now();

const graficoFuerza = new Chart(
  elemento("graficoFuerza").getContext("2d"),
  {
    type: "line",
    data: {
      labels: etiquetasGrafico,
      datasets: [{
        label: "Fuerza detectada",
        data: puntosGrafico,
        borderColor: "#69db8c",
        backgroundColor: "rgba(105, 219, 140, 0.12)",
        borderWidth: 2.5,
        fill: true,
        tension: 0.32,
        pointRadius: 0,
        pointHitRadius: 8
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: {
        intersect: false,
        mode: "index"
      },
      plugins: {
        legend: {
          labels: { color: "#f5f5f5" }
        }
      },
      scales: {
        x: {
          ticks: {
            color: "#999",
            maxTicksLimit: 8
          },
          grid: { color: "#2a2a2a" },
          title: {
            display: true,
            text: "Tiempo transcurrido",
            color: "#999"
          }
        },
        y: {
          beginAtZero: true,
          ticks: { color: "#999" },
          grid: { color: "#2a2a2a" },
          title: {
            display: true,
            text: "Fuerza (kg)",
            color: "#999"
          }
        }
      }
    }
  }
);

function agregarLecturaAlGrafico(lectura) {
  const segundos = ((Date.now() - inicioGrafico) / 1000).toFixed(1);

  etiquetasGrafico.push(segundos + " s");
  puntosGrafico.push(Math.max(0, lectura));

  if (puntosGrafico.length > MAX_PUNTOS_GRAFICO) {
    puntosGrafico.shift();
    etiquetasGrafico.shift();
  }

  graficoFuerza.update("none");
}

function numeroSeguro(valor) {
  const n = Number(valor);
  return Number.isFinite(n) ? n : 0;
}

function formato(valor) {
  return numeroSeguro(valor).toFixed(2);
}

function actualizarValorEnVivo(valor) {
  const nodo = elemento("valor");
  const nuevoTexto = formato(valor);
  const nuevoValor = numeroSeguro(valor);
  const subio = nuevoValor > ultimoValorEnVivo;
  const bajo = nuevoValor < ultimoValorEnVivo;

  if (nodo.textContent !== nuevoTexto) {
    nodo.textContent = nuevoTexto;
  }

  if (bajo) {
    clearTimeout(temporizadorColorValor);
    nodo.classList.remove("dato-nuevo");
  } else if (subio) {
    clearTimeout(temporizadorColorValor);
    nodo.classList.add("dato-nuevo");
    temporizadorColorValor = setTimeout(() => {
      nodo.classList.remove("dato-nuevo");
    }, 800);
  }

  ultimoValorEnVivo = nuevoValor;
}

function mostrarConexion(ok, mensaje) {
  elemento("puntoConexion").className =
    "punto " + (ok ? "ok" : "error");

  elemento("textoConexion").textContent = mensaje;
  elemento("estadoFirebase").textContent =
    ok ? "Conectado" : "Sin conexión";
}

function mostrarEstado(texto) {
  const estado = String(texto || "ESPERANDO DATOS");
  elemento("estado").textContent = estado;
  elemento("estadoMedidor").textContent = estado;

  const activo = estado.toUpperCase().includes("GOLPE");

  elemento("estado").style.borderColor =
    activo ? "#69db8c" : "#444";

  elemento("estado").style.color =
    activo ? "#69db8c" : "#f5f5f5";
}

function actualizarHistorial(data) {
  const numero = Number(data.numeroGolpe || 0);
  const ultimo = numeroSeguro(data.ultimoPico);

  if (primeraLectura) {
    ultimoNumeroProcesado = numero;
    primeraLectura = false;

    if (numero > 0) {
      historial.push({
        numero: numero,
        valor: ultimo
      });
    }
  } else if (numero > ultimoNumeroProcesado) {
    // Si se registraron varios golpes entre consultas, guardar
    // el último resultado disponible que informa Firebase.
    historial.unshift({
      numero: numero,
      valor: ultimo
    });

    historial = historial.slice(0, 10);
    ultimoNumeroProcesado = numero;
  } else if (numero < ultimoNumeroProcesado) {
    // El contador pudo haberse reiniciado desde el Arduino.
    historial = [];
    ultimoNumeroProcesado = numero;
  }

  dibujarHistorial();
}

function dibujarHistorial() {
  const contenedor = elemento("historial");

  if (historial.length === 0) {
    contenedor.innerHTML =
      '<p class="vacio">Los nuevos remates aparecerán acá al finalizar cada golpe.</p>';
    return;
  }

  contenedor.replaceChildren();

  historial.forEach((item) => {
    const fila = document.createElement("div");
    fila.className = "fila-historial";

    const nombre = document.createElement("span");
    nombre.textContent = "Remate #" + item.numero;

    const valor = document.createElement("span");
    valor.textContent = formato(item.valor) + " kg";

    fila.append(nombre, valor);
    contenedor.appendChild(fila);
  });
}

function actualizarPagina(data) {
  // Durante un golpe se muestra el pico que va aumentando.
  // En reposo se muestra la lectura actual del sensor.
  const estado = String(data.estado || "LISTO");
  const golpeActivo =
    estado.toUpperCase().includes("GOLPE DETECTADO");

  const lectura = numeroSeguro(data.lectura);
  const pico = numeroSeguro(data.picoActual);

  // Cada consulta agrega una muestra real al gráfico.
  // La lectura instantánea permite observar la subida y bajada del golpe.
  agregarLecturaAlGrafico(lectura);

  const valorEnVivo = golpeActivo ? pico : lectura;

  actualizarValorEnVivo(valorEnVivo);
  elemento("ultimoPico").textContent = formato(data.ultimoPico);
  elemento("recordSesion").textContent = formato(data.recordSesion);
  elemento("numeroGolpe").textContent =
    String(Number(data.numeroGolpe || 0));

  mostrarEstado(estado);

  const porcentaje = Math.max(
    0,
    Math.min(100, (Math.abs(valorEnVivo) / ESCALA_BARRA) * 100)
  );

  elemento("barra").style.width = porcentaje + "%";

  elemento("detalleLectura").textContent = golpeActivo
    ? "Golpe en curso: mostrando el pico detectado."
    : "Lectura actual del sensor. El último remate se conserva por separado.";

  elemento("horaActualizacion").textContent =
    new Date().toLocaleTimeString("es-AR");

  actualizarHistorial(data);
}

async function consultarFirebase() {
  if (consultaEnCurso) return;
  consultaEnCurso = true;

  try {
    const respuesta = await fetch(
      FIREBASE_URL + "?t=" + Date.now(),
      { cache: "no-store" }
    );

    if (!respuesta.ok) {
      throw new Error("HTTP " + respuesta.status);
    }

    const data = await respuesta.json();

    if (!data || typeof data !== "object") {
      throw new Error("Firebase no contiene datos del medidor");
    }

    mostrarConexion(true, "Firebase conectado");
    actualizarPagina(data);

  } catch (error) {
    mostrarConexion(false, "Error de conexión");
    elemento("detalleLectura").textContent =
      "No se pudieron obtener datos. Revisá el Wi-Fi y las reglas de lectura de Firebase.";

    console.error("Error consultando Firebase:", error);

  } finally {
    consultaEnCurso = false;
  }
}

consultarFirebase();
setInterval(consultarFirebase, INTERVALO);
