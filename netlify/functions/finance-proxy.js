// netlify/functions/finance-proxy.js
const fetch = require('node-fetch');

exports.handler = async function(event, context) {
    // التعامل مع CORS
    const headers = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
    };

    if (event.httpMethod === 'OPTIONS') {
        return { statusCode: 200, headers, body: '' };
    }

    try {
        const { symbol, type = 'yahoo' } = event.queryStringParameters;
        
        if (!symbol) {
            return {
                statusCode: 400,
                headers,
                body: JSON.stringify({ error: 'رمز السهم مطلوب' })
            };
        }

        let url;
        
        switch (type) {
            case 'alpha':
                const apiKey = process.env.ALPHA_VANTAGE_KEY;
                if (!apiKey) {
                    return {
                        statusCode: 500,
                        headers,
                        body: JSON.stringify({ error: 'لم يتم تكوين مفتاح Alpha Vantage' })
                    };
                }
                url = `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=${symbol}&apikey=${apiKey}`;
                break;
            case 'yahoo':
            default:
                url = `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=1d&range=5d`;
        }

        console.log(`جلب البيانات من: ${url}`);
        const response = await fetch(url);
        
        if (!response.ok) {
            throw new Error(`خطأ في الاستجابة: ${response.status}`);
        }
        
        const data = await response.json();
        console.log('البيانات المستلمة:', JSON.stringify(data).substring(0, 200));

        return {
            statusCode: 200,
            headers,
            body: JSON.stringify({
                success: true,
                data: processFinanceData(data, type),
                source: type
            })
        };

    } catch (error) {
        console.error('خطأ في الخادم الوسيط:', error);
        return {
            statusCode: 500,
            headers,
            body: JSON.stringify({ 
                success: false,
                error: 'فشل في جلب البيانات: ' + error.message 
            })
        };
    }
};

function processFinanceData(rawData, source) {
    if (source === 'alpha') {
        const quote = rawData['Global Quote'];
        if (!quote || !quote['05. price']) {
            throw new Error('بيانات غير متوفرة من Alpha Vantage');
        }
        
        return {
            price: parseFloat(quote['05. price']),
            change: parseFloat(quote['09. change']),
            changePercent: parseFloat(quote['10. change percent'].replace('%', '')),
            volume: parseInt(quote['06. volume']),
            high: parseFloat(quote['03. high']),
            low: parseFloat(quote['04. low']),
            open: parseFloat(quote['02. open']),
            previousClose: parseFloat(quote['08. previous close'])
        };
    } else {
        // Yahoo Finance
        const result = rawData.chart?.result?.[0];
        if (!result) {
            throw new Error('بيانات غير متوفرة من Yahoo Finance');
        }

        const meta = result.meta;
        const previousClose = meta.previousClose;
        const currentPrice = meta.regularMarketPrice;
        const change = currentPrice - previousClose;
        const changePercent = (change / previousClose) * 100;

        return {
            price: currentPrice,
            change: change,
            changePercent: changePercent,
            volume: meta.regularMarketVolume,
            high: meta.regularMarketDayHigh || meta.fiftyTwoWeekHigh,
            low: meta.regularMarketDayLow || meta.fiftyTwoWeekLow,
            open: meta.regularMarketOpen,
            previousClose: previousClose
        };
    }
}
