import { AstNode, AstNodeDescription, AstUtils, DefaultScopeProvider, EMPTY_SCOPE, ReferenceInfo, Scope } from "langium";
import { AttributeDefinition, ClassDefinition, DefinitionModule, Import, isAttribute, isClassDefinition, isConstantDefinition, 
    isDataDescription, isDataTypeDefinition, 
    isEnumDefinition, 
    isEnumLiteralDefinition, 
    isFunctionDefinition, isNamedVariable, isProblemInstance, 
    isTypeDefinition} from "./generated/ast.js";

export class EvoalScopeProvider extends DefaultScopeProvider {

    override getScope(context: ReferenceInfo): Scope {
        const document = AstUtils.getDocument(context.container);
        const model = document.parseResult.value as DefinitionModule;
    
        if (isAttribute(context.container) && context.property === 'definition') {
            const attribute = context.container;
            let container: AstNode | undefined = attribute.$container;
    
            // Walk up to find a container with a 'definition' reference
            while (container) {
                const candidate = container as any;
                if ('definition' in candidate && candidate.definition?.ref) {
                    const type = candidate.definition.ref;
                    if (isClassDefinition(type)) {
                        const attributes = this.getAllAttributes(type);
                        const descriptions = attributes
                            .filter(attr => attr.name)
                            .map(attr => this.descriptions.createDescription(attr, attr.name!));
                        return this.createScope(descriptions);
                    }
                }
                container = container.$container;
            }
    
            return EMPTY_SCOPE;
        }
    
        // local scope resolves unqualified names
        const localScope = this.getLocalScope(model, context);
    
        // imports from global scope, but needs to deal with fully qualified name issue
        const importScope = this.getImportScope(model, context);
    
        // combine local and imported scope descriptions
        const allDescriptions = [
            ...importScope.getAllElements(),
            ...localScope.getAllElements()
        ];
        return this.createScope(allDescriptions);
    }

    getAllAttributes(typeDef: ClassDefinition): AttributeDefinition[] {
        const result: AttributeDefinition[] = [];
        const visited = new Set<ClassDefinition>();
    
        function collect(current: ClassDefinition | undefined) {
            if (!current || visited.has(current)) return;
            visited.add(current);
            //console.log(current.$type);
    
            if (Array.isArray(current.attributes)) {
                result.push(...current.attributes);
            } else {
                //console.log("attributes are not an array");
                //console.log(current.$type);
            }
    
            collect(current.superType?.ref);
        }
    
        collect(typeDef);
        return result;
    }

    private getLocalScope(model: AstNode, context: ReferenceInfo): Scope {
        const document = AstUtils.getDocument(context.container);
        const descriptions: AstNodeDescription[] = [];
    
        for (const node of AstUtils.streamAllContents(model)) {
            if (
                isTypeDefinition(node) || 
                isConstantDefinition(node) || 
                isFunctionDefinition(node) ||
                isDataDescription(node) || 
                isProblemInstance(node) || 
                isDataTypeDefinition(node) ||
                isEnumDefinition(node) || 
                isEnumLiteralDefinition(node) ||
                isNamedVariable(node)
            ) {
                //console.log("in local scope provision")
                if (node.name) {
                    // Create an AstNodeDescription with unqualified name, for enums use custom name provider
                    const qualifiedName = this.nameProvider.getName(node) ?? node.name;
                    descriptions.push(this.descriptions.createDescription(node, qualifiedName, document));
                }
            }
        }
    
        return this.createScope(descriptions);
    }
    

    private getImportScope(model: DefinitionModule, context: ReferenceInfo): Scope {
        const importedNamespaces = new Set<string>();
        const imports: Import[] = model.imports;
    
        for (const imp of imports) {
            importedNamespaces.add(imp.importedNamespace);
        }
    
        const all = this.indexManager.allElements().toArray();
        const aliasDescriptions: AstNodeDescription[] = [];
    
        for (const desc of all) {
            if (!desc.node) continue;
            const fqn = desc.name;
            for (const namespace of importedNamespaces) {
                if (fqn === namespace || fqn.startsWith(namespace + '.')) {
                    const unqualified = fqn.slice(namespace.length).replace(/^\./, '');
                    if (!unqualified) continue;

                    const alias = this.descriptions.createDescription(
                        desc.node,
                        unqualified
                    );

                    aliasDescriptions.push(alias);
                    break;
                }
            }
        }
    
        return this.createScope(aliasDescriptions);
    }
}