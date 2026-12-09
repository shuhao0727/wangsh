/**
 * PDF.js 初始化配置
 * 解决生产模式下 GlobalWorkerOptions.workerSrc 未配置的问题
 */

// PDF.js 配置标志，避免重复配置
let pdfjsConfigured = false;

/**
 * 配置 PDF.js workerSrc
 * 对于 pdfjs-dist v6 ESM，worker 文件需要正确配置
 */
export async function configurePdfJs(): Promise<void> {
  if (pdfjsConfigured) {
    return;
  }

  try {
    // 动态导入 pdfjs-dist
    const pdfjs = await import('pdfjs-dist');

    // 设置 workerSrc
    // 在 Vite 构建中，我们需要使用正确的 worker 文件路径
    // pdfjs-dist v6 的 ESM worker 文件位于 node_modules/pdfjs-dist/build/pdf.worker.min.mjs
    // 在构建时，我们将其复制到 assets 目录

    if (import.meta.env.PROD) {
      // 生产环境：使用构建后的 worker 文件并附带版本查询参数，防止升级后命中旧缓存
      // 文件位于 /assets/pdf.worker.min.mjs（相对于网站根目录）
      const versionQuery = pdfjs.version ? `?v=${encodeURIComponent(pdfjs.version)}` : '';
      pdfjs.GlobalWorkerOptions.workerSrc = `/assets/pdf.worker.min.mjs${versionQuery}`;
    } else {
      // 开发环境：直接引用 node_modules 中的 worker 文件
      // 在开发服务器中，Vite 会处理 node_modules 的路径
      pdfjs.GlobalWorkerOptions.workerSrc = '/node_modules/pdfjs-dist/build/pdf.worker.min.mjs';
    }

    const logger = await import('../services/logger');
    logger.logger.debug('PDF.js configured with workerSrc:', pdfjs.GlobalWorkerOptions.workerSrc);
    pdfjsConfigured = true;
  } catch (error) {
    const logger = await import('../services/logger');
    logger.logger.error('Failed to configure PDF.js:', error);
    throw error;
  }
}

/**
 * 获取配置好的 PDF.js 实例
 */
export async function getPdfJs(): Promise<typeof import("pdfjs-dist")> {
  await configurePdfJs();
  return await import('pdfjs-dist');
}
