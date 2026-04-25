/**
 * Base type for all modules.
 */
interface Module {
    /**
     * List of imports, which can include other modules.
     */
    imports: Import[];

    /**
     * The name of the module, which is a qualified name (e.g., "com.example.module").
     */
    name:string;
}

/**
 * An import of another module
 */
interface Import {

	/**
	 * Name of the imported language.
	 */
	language : string;

	/**
	 * The imported module
	 */
	importedNamespace : string;
}

